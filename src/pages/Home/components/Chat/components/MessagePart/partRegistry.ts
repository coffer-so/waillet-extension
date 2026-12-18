import type { ComponentProps } from 'react'

import type { UIMessage } from 'ai'

import { NoticeLine } from '../NoticeLine'
import { ProposalCard } from '../ProposalCard'

export const PartRegistry = {
  proposal: ProposalCard,
  notice: NoticeLine,
} as const

export type AgentDataTypes = {
  [Name in keyof typeof PartRegistry]: ComponentProps<
    (typeof PartRegistry)[Name]
  >['data']
}

export type AgentDataName = keyof AgentDataTypes

export type AgentMessage = UIMessage<never, AgentDataTypes>

export type AgentMessagePart = AgentMessage['parts'][number]
