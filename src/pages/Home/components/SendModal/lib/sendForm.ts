import { getChainAdapter } from '@/shared/chains'
import {
  buildSolanaTransfer,
  isSolanaAddress,
} from '@/shared/chains/solana/transfer'
import type { ChainId, EvmAddress, TokenBalance } from '@/shared/types/chain'
import type { SignRequest } from '@/shared/types/review'
import { parseDecimalAmount } from '@/shared/utils/amount'

const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/

const AVALANCHE_TRANSFER_TOKENS = ['AVAX', 'USDC'] as const

type AvalancheTransferToken = (typeof AVALANCHE_TRANSFER_TOKENS)[number]

const NATIVE_FEE_RESERVE = {
  solana: 1_000_000n,
  avalanche: 10_000_000_000_000_000n,
} as const satisfies Record<ChainId, bigint>

const isAvalancheTransferToken = (
  symbol: string
): symbol is AvalancheTransferToken =>
  AVALANCHE_TRANSFER_TOKENS.some((token) => token === symbol)

export const sendableTokens = (chain: ChainId, balances: TokenBalance[]) =>
  balances.filter(
    (balance) =>
      balance.raw > 0n &&
      (chain === 'solana' || isAvalancheTransferToken(balance.symbol))
  )

export const isValidRecipient = (chain: ChainId, value: string) =>
  chain === 'solana' ? isSolanaAddress(value) : EVM_ADDRESS.test(value)

export const parseAmount = (value: string, decimals: number) => {
  try {
    const raw = parseDecimalAmount(value.trim(), decimals)
    return raw > 0n ? raw : null
  } catch {
    return null
  }
}

export const maxSendable = (token: TokenBalance) => {
  if (token.id !== 'native') return token.raw
  const reserve = NATIVE_FEE_RESERVE[token.chain]
  return token.raw > reserve ? token.raw - reserve : 0n
}

type SendInput = {
  owner: string
  token: TokenBalance
  recipient: string
  amount: string
}

export const buildSendRequest = async (
  input: SendInput
): Promise<SignRequest> => {
  const { owner, token, recipient, amount } = input
  if (token.chain === 'solana') {
    const raw = parseAmount(amount, token.decimals)
    if (raw === null) throw new Error('Invalid amount')
    return buildSolanaTransfer({ owner, recipient, token, amount: raw })
  }
  if (!isAvalancheTransferToken(token.symbol))
    throw new Error('Unsupported token')
  const [request] = await getChainAdapter('avalanche').buildAction(
    {
      family: 'avalanche',
      op: 'transfer',
      token: token.symbol,
      amount: amount.trim(),
      to: recipient as EvmAddress,
    },
    owner
  )
  if (!request) throw new Error('Nothing to sign')
  return request
}
