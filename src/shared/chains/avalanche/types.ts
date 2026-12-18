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
  | {
      kind: 'aave.borrow'
      asset: EvmAddress
      amount: bigint
      interestRateMode: bigint
      referralCode: number
      onBehalfOf: EvmAddress
    }
  | {
      kind: 'aave.repay'
      asset: EvmAddress
      amount: bigint
      interestRateMode: bigint
      onBehalfOf: EvmAddress
    }

export type SwapCall = {
  kind: 'uniswap.exactInputSingle'
  deadline: bigint
  tokenIn: EvmAddress
  tokenOut: EvmAddress
  fee: number
  recipient: EvmAddress
  amountIn: bigint
  amountOutMinimum: bigint
  sqrtPriceLimitX96: bigint
}

export type DecodedCall = TokenCall | PoolCall | SwapCall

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
