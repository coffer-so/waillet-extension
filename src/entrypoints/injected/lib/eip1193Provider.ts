import { AVALANCHE_CHAIN_ID_HEX } from '@/shared/config/chainIds'
import { RpcError } from '@/shared/lib/messaging/protocol'
import type { DappMethod } from '@/shared/lib/messaging/protocol'

import type { Bridge } from './bridge'

type RequestArguments = { method: string; params?: unknown }
type Listener = (...args: unknown[]) => void

export type Eip1193Provider = {
  isCWallet: true
  request: (args: RequestArguments) => Promise<unknown>
  on: (event: string, listener: Listener) => Eip1193Provider
  removeListener: (event: string, listener: Listener) => Eip1193Provider
}

const FORWARDED_METHODS: readonly string[] = [
  'eth_requestAccounts',
  'eth_accounts',
  'eth_sendTransaction',
  'personal_sign',
  'eth_signTypedData_v4',
] satisfies DappMethod[]

const ACCOUNT_METHODS: readonly string[] = [
  'eth_requestAccounts',
  'eth_accounts',
]

const rpcError = (error: { code: number; message: string }) =>
  Object.assign(new Error(error.message), { code: error.code })

const toAddresses = (value: unknown) =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : []

const readChainId = (params: unknown) => {
  if (!Array.isArray(params)) return null
  const [first] = params as unknown[]
  if (typeof first !== 'object' || first === null) return null
  const { chainId } = first as { chainId?: unknown }
  return typeof chainId === 'string' ? chainId.toLowerCase() : null
}

export const createEip1193Provider = (bridge: Bridge): Eip1193Provider => {
  const listeners = new Map<string, Set<Listener>>()
  let accounts: string[] = []
  let connected = false

  const emit = (event: string, ...args: unknown[]) => {
    listeners.get(event)?.forEach((listener) => listener(...args))
  }

  const setAccounts = (next: string[]) => {
    const unchanged =
      next.length === accounts.length &&
      next.every((address, index) => accounts[index] === address)
    if (unchanged) return
    accounts = next
    if (next.length > 0 && !connected) {
      connected = true
      emit('connect', { chainId: AVALANCHE_CHAIN_ID_HEX })
    }
    emit('accountsChanged', next)
  }

  bridge.onEvent(({ event, chain, data }) => {
    if (chain !== 'avalanche') return
    if (event === 'accountsChanged') setAccounts(toAddresses(data))
    if (event === 'chainChanged') emit('chainChanged', data)
    if (event === 'disconnect') {
      setAccounts([])
      connected = false
      emit('disconnect', rpcError(RpcError.expired))
    }
  })

  const request = async (args: RequestArguments) => {
    const method = typeof args?.method === 'string' ? args.method : ''
    if (method === 'eth_chainId') return AVALANCHE_CHAIN_ID_HEX
    if (method === 'wallet_switchEthereumChain') {
      if (readChainId(args.params) === AVALANCHE_CHAIN_ID_HEX) return null
      throw rpcError(RpcError.chainNotAllowed)
    }
    if (!FORWARDED_METHODS.includes(method)) {
      throw rpcError(RpcError.unsupported)
    }
    const result = await bridge.request(
      'avalanche',
      method as DappMethod,
      args.params ?? []
    )
    if (ACCOUNT_METHODS.includes(method)) setAccounts(toAddresses(result))
    return result
  }

  const provider: Eip1193Provider = {
    isCWallet: true,
    request,
    on: (event, listener) => {
      const set = listeners.get(event) ?? new Set<Listener>()
      set.add(listener)
      listeners.set(event, set)
      return provider
    },
    removeListener: (event, listener) => {
      listeners.get(event)?.delete(listener)
      return provider
    },
  }

  return provider
}
