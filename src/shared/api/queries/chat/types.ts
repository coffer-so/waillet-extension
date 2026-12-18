import type { ChainId, EvmAddress } from '@/shared/types/chain'

export type ChatMessageParams = {
  session: string
  message: string
  chain: ChainId
  evm_address?: EvmAddress
}

export type SendChatParams = {
  message: string
  chain: ChainId
  evmAddress?: EvmAddress
}
