import type { ComponentProps } from 'react'

import type { UIMessage } from 'ai'

import {
  OpportunitiesBlock,
  PortfolioBlock,
  PositionsBlock,
  PriceChangesBlock,
  QuotesBlock,
} from '../blocks'
import { BuilderCard } from '../BuilderCard'
import { NoticeLine } from '../NoticeLine'
import { SuggestionsPart } from '../SuggestionsPart'
import { TransactionCard } from '../TransactionCard'

export const PartRegistry = {
  notice: NoticeLine,
  portfolio: PortfolioBlock,
  positions: PositionsBlock,
  priceChanges: PriceChangesBlock,
  opportunities: OpportunitiesBlock,
  quotes: QuotesBlock,
  suggestions: SuggestionsPart,
  builder: BuilderCard,
  transaction: TransactionCard,
} as const

export type AgentDataTypes = {
  [Name in keyof typeof PartRegistry]: ComponentProps<
    (typeof PartRegistry)[Name]
  >
}

export type AgentDataName = keyof AgentDataTypes

export type AgentMessage = UIMessage<never, AgentDataTypes>

export type AgentMessagePart = AgentMessage['parts'][number]
