import { browser } from 'wxt/browser'
import type { Browser } from 'wxt/browser'

import { createEnvelope } from '@/shared/lib/messaging/channels'
import {
  Channel,
  parseApprovalMessage,
  parseDappRequest,
  RpcError,
} from '@/shared/lib/messaging/protocol'
import type {
  ApprovalAnswerReply,
  ApprovalGetReply,
  ApprovalMessage,
  DappMethod,
  DappRequest,
  DappResponse,
  PendingDappRequest,
} from '@/shared/lib/messaging/protocol'
import { toDappError, toDappResult } from '@/shared/lib/messaging/rpcErrors'
import type { RpcErrorShape } from '@/shared/lib/messaging/rpcErrors'
import { StorageKeys } from '@/shared/lib/messaging/storageKeys'
import type { ChainId } from '@/shared/types/chain'
import type { DappEvent } from '@/shared/types/dapp'

import { approvalWindows } from './approvalWindows'
import { createCooldown } from './cooldown'
import { grants } from './grants'
import { isExtensionSender } from './isExtensionSender'

type Sender = Browser.runtime.MessageSender
type StorageChanges = Record<string, Browser.storage.StorageChange>

type RouterDeps = {
  now?: () => number
  createId?: () => string
  pendingTtlMs?: number
}

type OpenRequest = {
  request: PendingDappRequest
  pageId: string
  windowId: number | null
  respond: (response: DappResponse) => void
  timer: ReturnType<typeof setTimeout> | null
}

type Outcome = { result: unknown } | { error: RpcErrorShape }

const AVALANCHE_CHAIN_ID_HEX = '0xa86a'
const PENDING_TTL_MS = 4 * 60 * 1000 + 50 * 1000
const WALLET_KEYS: readonly string[] = [
  StorageKeys.addresses,
  StorageKeys.activeChain,
]

const MethodChainDictionary = {
  connect: 'solana',
  disconnect: 'solana',
  signIn: 'solana',
  signMessage: 'solana',
  signTransaction: 'solana',
  signAllTransactions: 'solana',
  signAndSendTransaction: 'solana',
  eth_requestAccounts: 'avalanche',
  eth_accounts: 'avalanche',
  eth_chainId: 'avalanche',
  eth_sendTransaction: 'avalanche',
  personal_sign: 'avalanche',
  eth_signTypedData_v4: 'avalanche',
  wallet_switchEthereumChain: 'avalanche',
} as const satisfies Record<DappMethod, ChainId>

const RevokeEventDictionary = {
  solana: { event: 'disconnect', data: null },
  avalanche: { event: 'accountsChanged', data: [] },
} as const satisfies Record<ChainId, Omit<DappEvent, 'chain'>>

const CONNECT_METHODS: readonly DappMethod[] = [
  'connect',
  'eth_requestAccounts',
]

const readOrigin = (sender: Sender) => {
  const raw = sender.origin ?? sender.url
  if (!raw || raw === 'null') return null
  try {
    const { protocol, origin } = new URL(raw)
    return protocol === 'https:' || protocol === 'http:' ? origin : null
  } catch {
    return null
  }
}

const readAddress = async (chain: ChainId) => {
  const stored = (await browser.storage.local.get(StorageKeys.addresses))[
    StorageKeys.addresses
  ]
  if (typeof stored !== 'object' || stored === null) return null
  const address = (stored as Record<string, unknown>)[chain]
  return typeof address === 'string' && address.length > 0 ? address : null
}

const readChainId = (params: unknown) => {
  if (!Array.isArray(params)) return null
  const [first] = params as unknown[]
  if (typeof first !== 'object' || first === null) return null
  const { chainId } = first as { chainId?: unknown }
  return typeof chainId === 'string' ? chainId.toLowerCase() : null
}

const readApprovedAccount = (result: unknown) => {
  if (typeof result !== 'object' || result === null) return null
  const { accounts } = result as { accounts?: unknown }
  if (!Array.isArray(accounts) || accounts.length !== 1) return null
  const [account] = accounts as unknown[]
  return typeof account === 'string' ? account : null
}

const readSignInAddress = (result: unknown) => {
  if (typeof result !== 'object' || result === null) return null
  const { address } = result as { address?: unknown }
  return typeof address === 'string' ? address : null
}

const connectResult = (chain: ChainId, address: string) =>
  chain === 'solana' ? { accounts: [address] } : [address]

const changed = (change: Browser.storage.StorageChange | undefined) =>
  change !== undefined &&
  JSON.stringify(change.oldValue ?? null) !==
    JSON.stringify(change.newValue ?? null)

export const createRouter = (deps: RouterDeps = {}) => {
  const now = deps.now ?? Date.now
  const createId = deps.createId ?? (() => crypto.randomUUID())
  const pendingTtlMs = deps.pendingTtlMs ?? PENDING_TTL_MS
  const cooldown = createCooldown(now)
  const open = new Map<string, OpenRequest>()
  const connectedTabs = new Map<number, Set<ChainId>>()

  const trackTab = (tabId: number | null, chain: ChainId) => {
    if (tabId === null) return
    const chains = connectedTabs.get(tabId) ?? new Set<ChainId>()
    chains.add(chain)
    connectedTabs.set(tabId, chains)
  }

  const reply = (pageId: string, outcome: Outcome): DappResponse =>
    'error' in outcome
      ? toDappError(pageId, outcome.error)
      : toDappResult(pageId, outcome.result)

  const take = (id: string) => {
    const entry = open.get(id)
    if (!entry) return null
    open.delete(id)
    if (entry.timer !== null) clearTimeout(entry.timer)
    return entry
  }

  const settle = (id: string, outcome: Outcome) => {
    const entry = take(id)
    if (!entry) return null
    entry.respond(reply(entry.pageId, outcome))
    return entry
  }

  const expire = (id: string) => {
    const entry = settle(id, { error: RpcError.expired })
    if (entry && entry.windowId !== null) {
      void approvalWindows.close(entry.windowId)
    }
  }

  const requestApproval = (
    request: DappRequest,
    origin: string,
    tabId: number | null,
    address: string
  ) => {
    if (cooldown.isActive(origin, tabId)) {
      return Promise.resolve(toDappError(request.id, RpcError.userRejected))
    }
    const busy = [...open.values()].some(
      (entry) => entry.request.origin === origin
    )
    if (busy) {
      return Promise.resolve(toDappError(request.id, RpcError.userRejected))
    }
    const id = createId()
    const pending: PendingDappRequest = {
      ...request,
      id,
      origin,
      tabId,
      address,
      createdAt: now(),
    }
    return new Promise<DappResponse>((resolve) => {
      const entry: OpenRequest = {
        request: pending,
        pageId: request.id,
        windowId: null,
        respond: resolve,
        timer: null,
      }
      open.set(id, entry)
      entry.timer = setTimeout(() => expire(id), pendingTtlMs)
      approvalWindows
        .open(id)
        .catch(() => null)
        .then((windowId) => {
          if (windowId === null) {
            settle(id, { error: RpcError.userRejected })
            return
          }
          if (open.get(id) === entry) {
            entry.windowId = windowId
            return
          }
          void approvalWindows.close(windowId)
        })
    })
  }

  const route = async (
    request: DappRequest,
    origin: string,
    tabId: number | null
  ): Promise<DappResponse> => {
    const { id, chain, method, params } = request
    if (MethodChainDictionary[method] !== chain) {
      return toDappError(id, RpcError.unsupported)
    }
    if (method === 'eth_chainId') {
      return toDappResult(id, AVALANCHE_CHAIN_ID_HEX)
    }
    if (method === 'wallet_switchEthereumChain') {
      return readChainId(params) === AVALANCHE_CHAIN_ID_HEX
        ? toDappResult(id, null)
        : toDappError(id, RpcError.chainNotAllowed)
    }
    const address = await readAddress(chain)
    if (!address) {
      return method === 'eth_accounts'
        ? toDappResult(id, [])
        : toDappError(id, RpcError.unauthorized)
    }
    const granted = (await grants.find(chain, origin))?.address === address
    if (granted) trackTab(tabId, chain)

    if (method === 'eth_accounts') {
      return toDappResult(id, granted ? [address] : [])
    }
    if (method === 'disconnect') {
      await grants.remove(chain, origin)
      return toDappResult(id, null)
    }
    if (CONNECT_METHODS.includes(method)) {
      if (granted) return toDappResult(id, connectResult(chain, address))
      const silent =
        typeof params === 'object' &&
        params !== null &&
        (params as { silent?: unknown }).silent === true
      if (silent) return toDappResult(id, { accounts: [] })
      return requestApproval(request, origin, tabId, address)
    }
    if (method === 'signIn' || granted) {
      return requestApproval(request, origin, tabId, address)
    }
    return toDappError(id, RpcError.unauthorized)
  }

  const grantFor = async (request: PendingDappRequest, address: string) => {
    if (address !== request.address) return false
    if ((await readAddress(request.chain)) !== address) return false
    await grants.save({
      chain: request.chain,
      origin: request.origin,
      address,
      grantedAt: now(),
    })
    trackTab(request.tabId, request.chain)
    return true
  }

  const resolveResult = async (
    request: PendingDappRequest,
    result: unknown
  ): Promise<Outcome | null> => {
    if (CONNECT_METHODS.includes(request.method)) {
      const account = readApprovedAccount(result)
      if (!account || !(await grantFor(request, account))) return null
      return { result: connectResult(request.chain, account) }
    }
    if (request.method === 'signIn') {
      const address = readSignInAddress(result)
      if (!address || !(await grantFor(request, address))) return null
      return { result }
    }
    return { result }
  }

  const answer = async (
    message: Extract<ApprovalMessage, { op: 'answer' }>
  ): Promise<ApprovalAnswerReply> => {
    const entry = take(message.id)
    if (!entry) return { ok: false }
    const outcome: Outcome | null = message.error
      ? { error: message.error }
      : await resolveResult(entry.request, message.result)
    entry.respond(
      reply(entry.pageId, outcome ?? { error: RpcError.userRejected })
    )
    if (entry.windowId !== null) await approvalWindows.close(entry.windowId)
    return { ok: outcome !== null }
  }

  const handleDapp = (data: unknown, sender: Sender) => {
    if (sender.id !== browser.runtime.id) return undefined
    const origin = readOrigin(sender)
    const request = parseDappRequest(data)
    if (!origin || !request) return undefined
    return route(request, origin, sender.tab?.id ?? null)
  }

  const handleApproval = (
    data: unknown,
    sender: Sender
  ): Promise<ApprovalGetReply | ApprovalAnswerReply> | undefined => {
    if (!isExtensionSender(sender)) return undefined
    const message = parseApprovalMessage(data)
    if (!message) return undefined
    if (message.op === 'get') {
      return Promise.resolve({
        request: open.get(message.id)?.request ?? null,
      })
    }
    return answer(message)
  }

  const handleWindowRemoved = (windowId: number) => {
    const found = [...open.values()].find(
      (entry) => entry.windowId === windowId
    )
    if (!found) return
    cooldown.start(found.request.origin, found.request.tabId)
    settle(found.request.id, { error: RpcError.userRejected })
  }

  const notifyTabs = async () => {
    const targets = [...connectedTabs.entries()]
    connectedTabs.clear()
    await Promise.all(
      targets.flatMap(([tabId, chains]) =>
        [...chains].map((chain) =>
          browser.tabs
            .sendMessage(
              tabId,
              createEnvelope(Channel.content, {
                ...RevokeEventDictionary[chain],
                chain,
              })
            )
            .catch(() => undefined)
        )
      )
    )
  }

  const handleStorageChange = async (changes: StorageChanges) => {
    if (!WALLET_KEYS.some((key) => changed(changes[key]))) return
    await grants.clear()
    const windows = [...open.keys()]
      .map((id) => settle(id, { error: RpcError.userRejected })?.windowId)
      .filter((windowId): windowId is number => typeof windowId === 'number')
    await Promise.all(windows.map(approvalWindows.close))
    await notifyTabs()
  }

  browser.windows.onRemoved.addListener(handleWindowRemoved)
  browser.storage.local.onChanged.addListener(handleStorageChange)

  return { handleDapp, handleApproval }
}
