import type {
  BuilderFamily,
  WalletUiBlockOf,
  WalletUiReply,
} from '@/shared/lib/walletUi'
import type { ChainId, WalletAddresses } from '@/shared/types/chain'
import type { ActionIntent, SignRequest } from '@/shared/types/review'

import type { SendPrefill } from '../../SendModal'

import { buildTransaction } from './buildTransaction'
import type { AgentDataPart } from './createAgentTransport'
import { externalBuilder } from './externalBuilder'
import { parseCommand } from './parseCommand'
import { parseSendIntent } from './parseIntent'

export type TransactionRecord = {
  cardId: string
  requests: SignRequest[]
  expiresAtMs: number
}

export type BuilderRecord = {
  cardId: string
  chain: ChainId
  prefill: SendPrefill | null
  intent: ActionIntent | null
}

export type ReplyParts = {
  parts: AgentDataPart[]
  transactions: TransactionRecord[]
  builders: BuilderRecord[]
}

type ReplyPartsInput = {
  reply: WalletUiReply
  message: string | null
  addresses: WalletAddresses
  receivedAt: number
  nextId: () => string
}

const BuilderChainDictionary = {
  coffer: 'solana',
  kamino: 'solana',
  jupiter: 'solana',
  avalanche: 'avalanche',
  send: null,
} as const satisfies Record<BuilderFamily, ChainId | null>

const portfolioTokens = (reply: WalletUiReply) =>
  reply.ui.blocks.flatMap((block) =>
    block.type === 'portfolio' ? block.tokens : []
  )

const builderRecord = (
  block: WalletUiBlockOf<'builder'>,
  chain: ChainId,
  message: string | null,
  cardId: string
): BuilderRecord => {
  if (block.family === 'send') {
    const intent = message === null ? null : parseSendIntent(message)
    return {
      cardId,
      chain,
      prefill: intent
        ? {
            recipient: intent.recipient,
            amount: intent.amount,
            asset: intent.asset,
          }
        : null,
      intent: null,
    }
  }
  const intent =
    block.family === 'coffer' && block.operation === 'swap' && message
      ? parseCommand(message, 'coffer')
      : null
  return { cardId, chain, prefill: null, intent }
}

const isBuilderAvailable = (
  block: WalletUiBlockOf<'builder'>,
  record: BuilderRecord
) => block.family === 'send' || record.intent !== null

export const replyParts = (input: ReplyPartsInput): ReplyParts => {
  const { reply, message, addresses, receivedAt, nextId } = input
  const { chain } = reply.ui
  const result: ReplyParts = { parts: [], transactions: [], builders: [] }
  for (const block of reply.ui.blocks) {
    switch (block.type) {
      case 'text':
        break
      case 'portfolio':
        result.parts.push({ type: 'data-portfolio', data: { chain, block } })
        break
      case 'positions':
        result.parts.push({ type: 'data-positions', data: { chain, block } })
        break
      case 'priceChanges':
        result.parts.push({
          type: 'data-priceChanges',
          data: { chain, block, tokens: portfolioTokens(reply) },
        })
        break
      case 'opportunities':
        result.parts.push({
          type: 'data-opportunities',
          data: { chain, block },
        })
        break
      case 'quotes':
        result.parts.push({ type: 'data-quotes', data: { chain, block } })
        break
      case 'suggestions':
        if (reply.suggestions.length > 0)
          result.parts.push({
            type: 'data-suggestions',
            data: { chain, block, items: reply.suggestions },
          })
        break
      case 'builder': {
        const cardId = `builder-${nextId()}`
        const builderChain = BuilderChainDictionary[block.family] ?? chain
        if (builderChain !== chain || message === null) break
        if (!externalBuilder(block.family, block.operation)) {
          const record = builderRecord(block, builderChain, message, cardId)
          if (!isBuilderAvailable(block, record)) break
          result.builders.push(record)
        }
        result.parts.push({
          type: 'data-builder',
          id: cardId,
          data: {
            cardId,
            family: block.family,
            operation: block.operation,
            chain: builderChain,
            status: 'available',
          },
        })
        break
      }
      case 'transaction': {
        const cardId = `transaction-${nextId()}`
        const built = buildTransaction({
          reply,
          block,
          message,
          addresses,
          receivedAt,
        })
        if (built.data.status === 'ready')
          result.transactions.push({
            cardId,
            requests: built.requests,
            expiresAtMs: built.data.expiresAtMs,
          })
        result.parts.push({
          type: 'data-transaction',
          id: cardId,
          data: { ...built.data, cardId },
        })
        break
      }
    }
  }
  return result
}
