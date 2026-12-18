import { decodeFunctionData, encodeAbiParameters } from 'viem'
import type { Hex } from 'viem'

import { AvalancheAddresses } from '@/shared/constants/tokens'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { getAvalancheBalances } from './balances'
import { setAvalancheTransport } from './client'
import { ERC20_ABI } from './constants'
import { createRpcMock, hexQuantity, RpcMockError } from './rpcMock'

const owner = TEST_ADDRESSES.avalanche

const tokenBalances: Record<string, bigint> = {
  [AvalancheAddresses.USDC.toLowerCase()]: 42_000_000n,
  [AvalancheAddresses.WAVAX.toLowerCase()]: 5n * 10n ** 17n,
}

const ethCall = (params: unknown[]) => {
  const [call] = params as [{ to: string; data: Hex }]
  const { functionName, args } = decodeFunctionData({
    abi: ERC20_ABI,
    data: call.data,
  })
  expect(functionName).toBe('balanceOf')
  expect(String(args[0]).toLowerCase()).toBe(owner.toLowerCase())
  return encodeAbiParameters(
    [{ type: 'uint256' }],
    [tokenBalances[call.to.toLowerCase()] ?? 0n]
  )
}

afterEach(() => {
  setAvalancheTransport(null)
})

describe('getAvalancheBalances', () => {
  it('reads AVAX and the USDC and WAVAX balances', async () => {
    const { transport } = createRpcMock({
      eth_getBalance: () => hexQuantity(2n * 10n ** 18n),
      eth_call: ethCall,
    })
    setAvalancheTransport(transport)

    const result = await getAvalancheBalances(owner)

    expect(result).toEqual({
      status: 'ok',
      balances: [
        {
          chain: 'avalanche',
          id: 'native',
          symbol: 'AVAX',
          decimals: 18,
          raw: 2n * 10n ** 18n,
        },
        {
          chain: 'avalanche',
          id: AvalancheAddresses.USDC,
          symbol: 'USDC',
          decimals: 6,
          raw: 42_000_000n,
        },
        {
          chain: 'avalanche',
          id: AvalancheAddresses.WAVAX,
          symbol: 'WAVAX',
          decimals: 18,
          raw: 5n * 10n ** 17n,
        },
      ],
    })
  })

  it('reports a wrong network as unavailable', async () => {
    const { transport, calls } = createRpcMock({
      eth_chainId: () => '0x1',
      eth_getBalance: () => hexQuantity(1n),
      eth_call: ethCall,
    })
    setAvalancheTransport(transport)

    const result = await getAvalancheBalances(owner)

    expect(result).toEqual({ status: 'unavailable', reason: 'wrongNetwork' })
    expect(calls.map((call) => call.method)).toEqual(['eth_chainId'])
  })

  it('reports a transport error as unavailable, never as zero', async () => {
    const { transport } = createRpcMock({
      eth_getBalance: () => {
        throw new RpcMockError(-32603, 'upstream down')
      },
      eth_call: ethCall,
    })
    setAvalancheTransport(transport)

    const result = await getAvalancheBalances(owner)

    expect(result.status).toBe('unavailable')
  })

  it('reports an unreachable RPC as unavailable', async () => {
    const { transport } = createRpcMock({
      eth_chainId: () => {
        throw new TypeError('fetch failed')
      },
    })
    setAvalancheTransport(transport)

    const result = await getAvalancheBalances(owner)

    expect(result).toEqual({ status: 'unavailable', reason: 'rpcUnavailable' })
  })
})
