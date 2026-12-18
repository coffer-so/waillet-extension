import { custom, numberToHex } from 'viem'
import type { Transport } from 'viem'

import { AVALANCHE_CHAIN_ID_HEX } from '@/shared/config/chains'

export type RpcHandler = (params: unknown[]) => unknown

export type RpcCall = { method: string; params: unknown[] }

export class RpcMockError extends Error {
  code: number
  data?: string
  constructor(code: number, message: string, data?: string) {
    super(message)
    this.code = code
    this.data = data
  }
}

export const createRpcMock = (handlers: Record<string, RpcHandler>) => {
  const calls: RpcCall[] = []
  const merged: Record<string, RpcHandler> = {
    eth_chainId: () => AVALANCHE_CHAIN_ID_HEX,
    ...handlers,
  }
  const transport: Transport = custom(
    {
      request: async ({
        method,
        params,
      }: {
        method: string
        params?: unknown[]
      }) => {
        const list = params ?? []
        calls.push({ method, params: list })
        const handler = merged[method]
        if (!handler) throw new RpcMockError(-32601, `No mock for ${method}`)
        return handler(list)
      },
    },
    { retryCount: 0 }
  )
  return { transport, calls }
}

export const hexQuantity = (value: bigint | number) => numberToHex(value)
