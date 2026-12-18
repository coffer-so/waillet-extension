import type { EvmAddress, TokenRef } from '@/shared/types/chain'

export type Erc20Token = TokenRef & { id: EvmAddress }

export type DecodedCall =
  | {
      kind: 'erc20.approve'
      token: Erc20Token
      spender: EvmAddress
      amount: bigint
    }
  | {
      kind: 'erc20.transfer'
      token: Erc20Token
      to: EvmAddress
      amount: bigint
    }
  | {
      kind: 'aave.supply'
      asset: EvmAddress
      amount: bigint
      onBehalfOf: EvmAddress
      referralCode: number
    }
  | { kind: 'aave.withdraw'; asset: EvmAddress; amount: bigint; to: EvmAddress }

export type TransactionStamp = {
  kind: 'transaction'
  owner: EvmAddress
  reviewedAt: number
  nonce: number
  gas: bigint
  maxFeePerGas: bigint
  maxPriorityFeePerGas: bigint
}

export type MessageStamp = {
  kind: 'message'
  owner: EvmAddress
  reviewedAt: number
}

export type ReviewStamp = TransactionStamp | MessageStamp
