import { decodeFunctionData, encodeAbiParameters, isAddressEqual } from 'viem'
import type { Hex } from 'viem'

import { AvalancheAddresses } from '@/shared/constants/tokens'
import { ChainNotAllowedError } from '@/shared/lib/errors'
import type { EvmAddress } from '@/shared/types/chain'
import type { ActionIntent } from '@/shared/types/review'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { setAvalancheTransport } from './client'
import { ERC20_ABI } from './constants'
import { createRpcMock, hexQuantity } from './rpcMock'
import {
  buildEvmTransfer,
  InsufficientBalanceError,
  InvalidAmountError,
} from './transfer'

type TransferIntent = Extract<ActionIntent, { op: 'transfer' }>

const owner = TEST_ADDRESSES.avalanche
const recipient: EvmAddress = '0x1111111111111111111111111111111111111111'
const avax = 10n ** 18n

const install = (
  balances: { avax: bigint; usdc: bigint },
  chainId?: string
) => {
  const mock = createRpcMock({
    ...(chainId ? { eth_chainId: () => chainId } : {}),
    eth_getBalance: () => hexQuantity(balances.avax),
    eth_call: (params) => {
      const [call] = params as [{ to: EvmAddress; data: Hex }]
      expect(isAddressEqual(call.to, AvalancheAddresses.USDC)).toBe(true)
      const { functionName, args } = decodeFunctionData({
        abi: ERC20_ABI,
        data: call.data,
      })
      expect(functionName).toBe('balanceOf')
      expect(isAddressEqual(args[0] as EvmAddress, owner)).toBe(true)
      return encodeAbiParameters([{ type: 'uint256' }], [balances.usdc])
    },
  })
  setAvalancheTransport(mock.transport)
  return mock
}

const intent = (
  token: TransferIntent['token'],
  amount: string
): TransferIntent => ({
  family: 'avalanche',
  op: 'transfer',
  amount,
  token,
  to: recipient,
})

afterEach(() => {
  setAvalancheTransport(null)
})

describe('buildEvmTransfer', () => {
  it('sends 1 AVAX as a value transfer', async () => {
    const { calls } = install({ avax: 2n * avax, usdc: 0n })

    const requests = await buildEvmTransfer(intent('AVAX', '1'), owner)

    expect(requests).toEqual([
      {
        kind: 'evm.transaction',
        source: { type: 'agent', chatSession: '' },
        transaction: { to: recipient, value: '0xde0b6b3a7640000' },
      },
    ])
    expect(calls.map(({ method }) => method)).toContain('eth_getBalance')
  })

  it('sends 2 USDC with an ERC-20 transfer', async () => {
    install({ avax: 0n, usdc: 3_000_000n })

    const requests = await buildEvmTransfer(intent('USDC', '2'), owner)

    expect(requests).toHaveLength(1)
    const [request] = requests
    if (request?.kind !== 'evm.transaction') throw new Error('kind')
    expect(request.source).toEqual({ type: 'agent', chatSession: '' })
    expect(request.transaction.to).toBe(AvalancheAddresses.USDC)
    expect(request.transaction.value).toBeUndefined()
    expect(request.transaction.gas).toBeUndefined()
    expect(request.transaction.nonce).toBeUndefined()
    const call = decodeFunctionData({
      abi: ERC20_ABI,
      data: request.transaction.data as Hex,
    })
    expect(call.functionName).toBe('transfer')
    expect(call.args).toEqual([recipient, 2_000_000n])
  })

  it('throws InsufficientBalanceError above the AVAX balance', async () => {
    install({ avax: avax / 2n, usdc: 0n })

    await expect(
      buildEvmTransfer(intent('AVAX', '1'), owner)
    ).rejects.toBeInstanceOf(InsufficientBalanceError)
  })

  it('throws InsufficientBalanceError above the USDC balance', async () => {
    install({ avax: 10n * avax, usdc: 1_999_999n })

    await expect(
      buildEvmTransfer(intent('USDC', '2'), owner)
    ).rejects.toBeInstanceOf(InsufficientBalanceError)
  })

  it('throws InvalidAmountError for a malformed or zero amount', async () => {
    const { calls } = install({ avax: avax, usdc: 1_000_000n })

    await expect(
      buildEvmTransfer(intent('USDC', '0.0000001'), owner)
    ).rejects.toBeInstanceOf(InvalidAmountError)
    await expect(
      buildEvmTransfer(intent('AVAX', '0'), owner)
    ).rejects.toBeInstanceOf(InvalidAmountError)
    expect(calls).toEqual([])
  })

  it('refuses a client on another chain', async () => {
    install({ avax: 2n * avax, usdc: 0n }, '0x1')

    await expect(
      buildEvmTransfer(intent('AVAX', '1'), owner)
    ).rejects.toBeInstanceOf(ChainNotAllowedError)
  })
})
