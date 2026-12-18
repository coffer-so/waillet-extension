import {
  Channel,
  parseDappResponse,
  RpcError,
} from '@/shared/lib/messaging/protocol'
import type { DappMethod, DappRequest } from '@/shared/lib/messaging/protocol'
import type { ChainId } from '@/shared/types/chain'
import type { DappEvent } from '@/shared/types/dapp'

export type BridgeError = Error & { code: number }

export type Bridge = {
  request: (
    chain: ChainId,
    method: DappMethod,
    params: unknown
  ) => Promise<unknown>
  onEvent: (listener: (event: DappEvent) => void) => () => void
}

type Pending = {
  resolve: (value: unknown) => void
  reject: (error: BridgeError) => void
  timer: ReturnType<typeof setTimeout>
}

const REQUEST_TIMEOUT_MS = 5 * 60 * 1000
const CHAINS: readonly string[] = ['solana', 'avalanche']
const EVENTS: readonly string[] = [
  'accountsChanged',
  'chainChanged',
  'disconnect',
]

const toBridgeError = (error: { code: number; message: string }) =>
  Object.assign(new Error(error.message), { code: error.code })

const readDetail = (event: Event): unknown => {
  const { detail } = event as CustomEvent<unknown>
  if (typeof detail !== 'string') return null
  try {
    return JSON.parse(detail)
  } catch {
    return null
  }
}

const toDappEvent = (value: unknown): DappEvent | null => {
  if (typeof value !== 'object' || value === null) return null
  const { event, chain, data } = value as Record<string, unknown>
  if (typeof event !== 'string' || !EVENTS.includes(event)) return null
  if (typeof chain !== 'string' || !CHAINS.includes(chain)) return null
  return { event, chain, data } as DappEvent
}

export const createBridge = (timeoutMs = REQUEST_TIMEOUT_MS): Bridge => {
  const pending = new Map<string, Pending>()
  const listeners = new Set<(event: DappEvent) => void>()

  window.addEventListener(Channel.content, (event) => {
    const value = readDetail(event)
    const response = parseDappResponse(value)
    if (response) {
      const entry = pending.get(response.id)
      if (!entry) return
      pending.delete(response.id)
      clearTimeout(entry.timer)
      if (response.error) entry.reject(toBridgeError(response.error))
      else entry.resolve(response.result ?? null)
      return
    }
    const dappEvent = toDappEvent(value)
    if (dappEvent) listeners.forEach((listener) => listener(dappEvent))
  })

  const request: Bridge['request'] = (chain, method, params) =>
    new Promise((resolve, reject) => {
      const id = crypto.randomUUID()
      const timer = setTimeout(() => {
        pending.delete(id)
        reject(toBridgeError(RpcError.expired))
      }, timeoutMs)
      pending.set(id, { resolve, reject, timer })
      const message: DappRequest = { id, chain, method, params }
      window.dispatchEvent(
        new CustomEvent(Channel.page, { detail: JSON.stringify(message) })
      )
    })

  const onEvent: Bridge['onEvent'] = (listener) => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }

  return { request, onEvent }
}
