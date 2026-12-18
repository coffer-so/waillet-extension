import { getChainAdapter } from '@/shared/chains'
import { verifyTransferPlan } from '@/shared/chains/solana/transferPlan'
import type { ChatReply } from '@/shared/types/agent'
import type { WalletAddresses } from '@/shared/types/chain'
import type { RequestSource, SignRequest } from '@/shared/types/review'

import { ChatCopyDictionary } from '../constants'
import type { ProposalSummary } from '../constants'

import { describeIntent, describePlan } from './describeProposal'
import { parseCommand } from './parseCommand'

export type Proposals =
  | { requests: SignRequest[]; summary: ProposalSummary | null }
  | { notice: string }

const failure = (error: unknown) =>
  error instanceof Error && error.message
    ? `${ChatCopyDictionary.buildFailed} ${error.message}`
    : ChatCopyDictionary.buildFailed

export const buildProposals = async (
  reply: ChatReply,
  message: string,
  addresses: WalletAddresses
): Promise<Proposals> => {
  const source: RequestSource = { type: 'agent', chatSession: reply.session }
  if (reply.plan) {
    try {
      return {
        requests: [verifyTransferPlan(reply.plan, addresses.solana, source)],
        summary: describePlan(reply.plan),
      }
    } catch {
      return { notice: ChatCopyDictionary.planInvalid }
    }
  }
  if (!reply.action) return { requests: [], summary: null }
  const intent = parseCommand(message, reply.action)
  if (!intent) return { notice: ChatCopyDictionary.unsupported }
  const chain = intent.family === 'coffer' ? 'solana' : 'avalanche'
  try {
    const built = await getChainAdapter(chain).buildAction(
      intent,
      addresses[chain]
    )
    return {
      requests: built.map((request) => ({ ...request, source })),
      summary: describeIntent(intent),
    }
  } catch (error) {
    return { notice: failure(error) }
  }
}
