import type {
  BuilderFamily,
  WalletUiBlockOf,
  WalletUiSuggestion,
} from '@/shared/lib/walletUi'
import type { ChainId } from '@/shared/types/chain'

export const ChatCopyDictionary = {
  placeholder: 'Ask the agent',
  send: 'Send',
  empty: 'Ask about your balances or tell the agent what to do.',
  typing: 'Agent is typing',
  unsupported: 'This action is not supported in this version.',
  buildFailed: 'Could not prepare this action.',
  unavailable: 'The agent is unavailable. Try again.',
  unverifiedReply: 'The agent reply could not be verified and was discarded.',
  staleReply: 'The reply was discarded because the wallet or network changed.',
  rejected: 'Request rejected.',
  confirmed: 'Transaction confirmed.',
  failed: 'Transaction failed.',
  unknown: 'Transaction sent. Its status is unknown.',
  expired: 'This transaction expired. Ask the agent for a fresh one.',
  explorer: 'View in explorer',
} as const satisfies Record<string, string>

export const WelcomeCopyDictionary = {
  loading: 'Preparing your wallet overview',
  limited: 'The wallet overview is rate limited. Try again in a minute.',
  unverified: 'The wallet overview could not be verified and was discarded.',
  unavailable: 'The wallet overview is unavailable right now.',
} as const satisfies Record<string, string>

export type ChatDraft = {
  id: number
  text: string
}

export type CardStatus =
  | 'partial'
  | 'ready'
  | 'preview'
  | 'unverified'
  | 'signed'
  | 'rejected'
  | 'failed'
  | 'cancelled'
  | 'expired'

export type SummaryRow = {
  label: string
  value: string
  tone?: 'default' | 'positive' | 'negative' | 'warning'
}

export type TransactionKind = WalletUiBlockOf<'transaction'>['kind']

export type TransactionCardData = {
  cardId: string
  kind: TransactionKind
  chain: ChainId
  title: string
  rows: SummaryRow[]
  risk: string | null
  note: string | null
  steps: string[]
  expiresAtMs: number
  status: CardStatus
}

export type BuilderStatus =
  | 'partial'
  | 'available'
  | 'building'
  | 'unavailable'
  | 'signed'
  | 'rejected'
  | 'failed'
  | 'cancelled'

export type BuilderCardData = {
  summary?: string
  swapDraft?: { input: 'SOL' | 'USDC'; suggested: string }
  swapAction?: 'Review' | 'Recheck'
  cardId: string
  family: BuilderFamily
  operation: string
  chain: ChainId
  status: BuilderStatus
}

export type PortfolioCardData = {
  chain: ChainId
  block: WalletUiBlockOf<'portfolio'>
}

export type PositionsCardData = {
  chain: ChainId
  block: WalletUiBlockOf<'positions'>
}

export type PricedAsset = {
  symbol: string
  priceUsd: string | null
  priceAt: number | null
}

export type PriceChangesCardData = {
  chain: ChainId
  block: WalletUiBlockOf<'priceChanges'>
  assets: Record<string, PricedAsset>
}

export type OpportunitiesCardData = {
  block: WalletUiBlockOf<'opportunities'>
}

export type QuotesCardData = {
  block: WalletUiBlockOf<'quotes'>
}

export type SuggestionsData = {
  items: WalletUiSuggestion[]
}

export type NoticeData = {
  text: string
  href: string | null
}
