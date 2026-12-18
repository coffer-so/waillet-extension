import { SolanaMints } from '@/shared/constants/tokens'
import type { TransferPlan } from '@/shared/types/agent'
import type { ActionIntent } from '@/shared/types/review'
import { formatRawAmount } from '@/shared/utils/amount'
import { shortenAddress } from '@/shared/utils/format'

import type { ProposalSummary } from '../constants'

const planToken = (mint: string | null) => {
  if (mint === null) return 'SOL'
  if (mint === SolanaMints.USDC) return 'USDC'
  return shortenAddress(mint)
}

export const describePlan = (plan: TransferPlan): ProposalSummary => ({
  kind: 'transfer',
  amount: formatRawAmount(BigInt(plan.amount), plan.decimals),
  token: planToken(plan.mint),
  recipient: plan.recipient,
  receive: null,
})

export const describeIntent = (intent: ActionIntent): ProposalSummary => {
  if (intent.family === 'coffer') {
    return {
      kind: 'swap',
      amount: intent.amount,
      token: intent.tokenIn,
      recipient: null,
      receive: intent.tokenOut,
    }
  }
  if (intent.op === 'transfer') {
    return {
      kind: 'transfer',
      amount: intent.amount,
      token: intent.token,
      recipient: intent.to,
      receive: null,
    }
  }
  return {
    kind: intent.op === 'aaveSupply' ? 'supply' : 'withdraw',
    amount: intent.amount,
    token: intent.token,
    recipient: null,
    receive: null,
  }
}
