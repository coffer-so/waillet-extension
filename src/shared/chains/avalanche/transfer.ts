import { encodeFunctionData, getAddress, toHex } from 'viem'

import { AvalancheAddresses, TokenDictionary } from '@/shared/constants/tokens'
import type { EvmAddress } from '@/shared/types/chain'
import type { ActionIntent, SignRequest } from '@/shared/types/review'
import { parseDecimalAmount } from '@/shared/utils/amount'

import { assertAvalancheMainnet, getAvalancheClient } from './client'
import { ERC20_ABI } from './constants'

type TransferIntent = Extract<ActionIntent, { op: 'transfer' }>

export class InsufficientBalanceError extends Error {
  override name = 'InsufficientBalanceError'
  constructor(symbol: string) {
    super(`Insufficient ${symbol} balance`)
  }
}

export class InvalidAmountError extends Error {
  override name = 'InvalidAmountError'
  constructor(amount: string) {
    super(`Invalid amount: ${amount}`)
  }
}

export const parseIntentAmount = (amount: string, decimals: number) => {
  let raw: bigint
  try {
    raw = parseDecimalAmount(amount, decimals)
  } catch {
    throw new InvalidAmountError(amount)
  }
  if (raw <= 0n) throw new InvalidAmountError(amount)
  return raw
}

export const evmTransactionRequest = (
  transaction: Extract<SignRequest, { kind: 'evm.transaction' }>['transaction']
): SignRequest => ({
  kind: 'evm.transaction',
  source: { type: 'agent', chatSession: '' },
  transaction,
})

const readBalance = async (
  token: TransferIntent['token'],
  owner: EvmAddress
) => {
  const client = getAvalancheClient()
  await assertAvalancheMainnet(client)
  if (token === 'AVAX') return client.getBalance({ address: owner })
  return client.readContract({
    address: AvalancheAddresses.USDC,
    abi: ERC20_ABI,
    functionName: 'balanceOf',
    args: [owner],
  })
}

export const buildEvmTransfer = async (
  intent: TransferIntent,
  owner: string
): Promise<SignRequest[]> => {
  const token = TokenDictionary.avalanche[intent.token]
  const amount = parseIntentAmount(intent.amount, token.decimals)
  const to = getAddress(intent.to)
  const balance = await readBalance(intent.token, getAddress(owner))
  if (balance < amount) throw new InsufficientBalanceError(token.symbol)
  if (intent.token === 'AVAX')
    return [evmTransactionRequest({ to, value: toHex(amount) })]
  return [
    evmTransactionRequest({
      to: AvalancheAddresses.USDC,
      data: encodeFunctionData({
        abi: ERC20_ABI,
        functionName: 'transfer',
        args: [to, amount],
      }),
    }),
  ]
}
