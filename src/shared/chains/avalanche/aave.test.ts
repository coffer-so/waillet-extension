import { decodeFunctionData, encodeAbiParameters, isAddressEqual } from 'viem'
import type { Hex } from 'viem'

import { AvalancheAddresses } from '@/shared/constants/tokens'
import type { EvmAddress } from '@/shared/types/chain'
import type { ActionIntent, SignRequest } from '@/shared/types/review'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { buildAaveAction } from './aave'
import { setAvalancheTransport } from './client'
import { AAVE_POOL_ABI, AaveATokens, ERC20_ABI } from './constants'
import { createRpcMock } from './rpcMock'
import { InsufficientBalanceError, InvalidAmountError } from './transfer'

type AaveIntent = Extract<ActionIntent, { op: 'aaveSupply' | 'aaveWithdraw' }>

const owner = TEST_ADDRESSES.avalanche
const agentSource = { type: 'agent', chatSession: '' } as const

type State = { usdc: bigint; aUsdc: bigint; allowance: bigint }

const install = (state: State) => {
  const reads: string[] = []
  const mock = createRpcMock({
    eth_call: (params) => {
      const [call] = params as [{ to: EvmAddress; data: Hex }]
      const { functionName, args } = decodeFunctionData({
        abi: ERC20_ABI,
        data: call.data,
      })
      expect(isAddressEqual(args[0] as EvmAddress, owner)).toBe(true)
      if (functionName === 'allowance') {
        expect(isAddressEqual(call.to, AvalancheAddresses.USDC)).toBe(true)
        expect(
          isAddressEqual(args[1] as EvmAddress, AvalancheAddresses.aavePool)
        ).toBe(true)
        reads.push('usdc.allowance')
        return encodeAbiParameters([{ type: 'uint256' }], [state.allowance])
      }
      expect(functionName).toBe('balanceOf')
      if (isAddressEqual(call.to, AaveATokens.USDC)) {
        reads.push('aUsdc.balanceOf')
        return encodeAbiParameters([{ type: 'uint256' }], [state.aUsdc])
      }
      expect(isAddressEqual(call.to, AvalancheAddresses.USDC)).toBe(true)
      reads.push('usdc.balanceOf')
      return encodeAbiParameters([{ type: 'uint256' }], [state.usdc])
    },
  })
  setAvalancheTransport(mock.transport)
  return { ...mock, reads }
}

const intent = (op: AaveIntent['op'], amount: string): AaveIntent => ({
  family: 'avalanche',
  op,
  amount,
  token: 'USDC',
})

const decode = (request: SignRequest | undefined) => {
  if (request?.kind !== 'evm.transaction') throw new Error('kind')
  const { to, data, value, gas, nonce } = request.transaction
  expect(request.source).toEqual(agentSource)
  expect({ value, gas, nonce }).toEqual({
    value: undefined,
    gas: undefined,
    nonce: undefined,
  })
  if (isAddressEqual(to, AvalancheAddresses.aavePool))
    return {
      to,
      ...decodeFunctionData({ abi: AAVE_POOL_ABI, data: data as Hex }),
    }
  return { to, ...decodeFunctionData({ abi: ERC20_ABI, data: data as Hex }) }
}

afterEach(() => {
  setAvalancheTransport(null)
})

describe('buildAaveAction', () => {
  it('approves the exact amount before supplying 20 USDC', async () => {
    install({ usdc: 25_000_000n, aUsdc: 0n, allowance: 19_999_999n })

    const requests = await buildAaveAction(intent('aaveSupply', '20'), owner)

    expect(requests.map(decode)).toEqual([
      {
        to: AvalancheAddresses.USDC,
        functionName: 'approve',
        args: [AvalancheAddresses.aavePool, 20_000_000n],
      },
      {
        to: AvalancheAddresses.aavePool,
        functionName: 'supply',
        args: [AvalancheAddresses.USDC, 20_000_000n, owner, 0],
      },
    ])
  })

  it('skips the approval when the allowance already covers 20 USDC', async () => {
    install({ usdc: 25_000_000n, aUsdc: 0n, allowance: 20_000_000n })

    const requests = await buildAaveAction(intent('aaveSupply', '20'), owner)

    expect(requests.map(decode)).toEqual([
      {
        to: AvalancheAddresses.aavePool,
        functionName: 'supply',
        args: [AvalancheAddresses.USDC, 20_000_000n, owner, 0],
      },
    ])
  })

  it('withdraws 5 USDC to the owner', async () => {
    const { reads } = install({ usdc: 0n, aUsdc: 5_000_000n, allowance: 0n })

    const requests = await buildAaveAction(intent('aaveWithdraw', '5'), owner)

    expect(requests.map(decode)).toEqual([
      {
        to: AvalancheAddresses.aavePool,
        functionName: 'withdraw',
        args: [AvalancheAddresses.USDC, 5_000_000n, owner],
      },
    ])
    expect(reads).toEqual(['aUsdc.balanceOf'])
  })

  it('throws InsufficientBalanceError when supplying above the USDC balance', async () => {
    install({ usdc: 19_999_999n, aUsdc: 0n, allowance: 0n })

    await expect(
      buildAaveAction(intent('aaveSupply', '20'), owner)
    ).rejects.toBeInstanceOf(InsufficientBalanceError)
  })

  it('throws InsufficientBalanceError when withdrawing above the supplied balance', async () => {
    install({ usdc: 100_000_000n, aUsdc: 4_999_999n, allowance: 0n })

    await expect(
      buildAaveAction(intent('aaveWithdraw', '5'), owner)
    ).rejects.toBeInstanceOf(InsufficientBalanceError)
  })

  it('throws InvalidAmountError for a malformed amount', async () => {
    const { calls } = install({ usdc: 0n, aUsdc: 0n, allowance: 0n })

    await expect(
      buildAaveAction(intent('aaveSupply', '1e6'), owner)
    ).rejects.toBeInstanceOf(InvalidAmountError)
    expect(calls).toEqual([])
  })
})
