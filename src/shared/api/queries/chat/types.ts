import type { ChainId, EvmAddress } from '@/shared/types/chain'

export type ChatMessageParams = {
  session: string
  message: string
  chain: ChainId
  account: string
  evm_address?: EvmAddress
}

export type SendChatParams = {
  message: string
  chain: ChainId
  account: string
  evmAddress?: EvmAddress
}

export type WalletOpenLocale = 'en' | 'ru'

export type WalletOpenParams = {
  session: string
  chain: ChainId
  account: string
  locale: WalletOpenLocale
}
