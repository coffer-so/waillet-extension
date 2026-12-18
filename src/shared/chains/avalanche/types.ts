import type { EvmAddress, TokenRef } from '@/shared/types/chain'

export type Erc20Token = TokenRef & { id: EvmAddress }

export type TokenCall =
  | {
      kind: 'erc20.approve'
      contract: EvmAddress
      spender: EvmAddress
      amount: bigint
    }
  | {
      kind: 'erc20.transfer'
      contract: EvmAddress
      to: EvmAddress
      amount: bigint
    }
  | {
      kind: 'erc20.transferFrom'
      contract: EvmAddress
      from: EvmAddress
      to: EvmAddress
      amount: bigint
    }
  | {
      kind: 'nft.setApprovalForAll'
      contract: EvmAddress
      operator: EvmAddress
      approved: boolean
    }

export type PoolCall =
  | {
      kind: 'aave.supply'
      asset: EvmAddress
      amount: bigint
      onBehalfOf: EvmAddress
      referralCode: number
    }
  | { kind: 'aave.withdraw'; asset: EvmAddress; amount: bigint; to: EvmAddress }

export type DecodedCall = TokenCall | PoolCall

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
