import { verifyAvalanchePlan } from '@/shared/chains/avalanche/plans'
import type { AvalanchePlanIntent } from '@/shared/chains/avalanche/plans'
import { verifyTransferPlan } from '@/shared/chains/solana/transferPlan'
import { SolanaMints, TokenDictionary } from '@/shared/constants/tokens'
import type {
  AvalancheAavePlan,
  AvalanchePlan,
  AvalancheSendPlan,
  AvalancheSwapPlan,
  SolanaSendPlan,
  TransactionStep,
  WalletUiBlockOf,
  WalletUiReply,
} from '@/shared/lib/walletUi'
import type { WalletAddresses } from '@/shared/types/chain'
import type { RequestSource, SignRequest } from '@/shared/types/review'
import { formatRawAmount, parseDecimalAmount } from '@/shared/utils/amount'
import { shortenAddress } from '@/shared/utils/format'

import type {
  SummaryRow,
  TransactionCardData,
  TransactionKind,
} from '../constants'

import { formatBps, formatRawToken, formatUnixTime } from './displayFormat'
import {
  parseAaveIntent,
  parseSendIntent,
  parseSwapIntent,
} from './parseIntent'

export const MAX_REVIEW_SECONDS = 45

const TransactionTitleDictionary = {
  'solana-send': 'Transfer',
  'avalanche-send': 'Transfer',
  'avalanche-swap': 'Swap on Uniswap',
  'avalanche-aave': 'Aave',
} as const satisfies Record<TransactionKind, string>

const AaveOperationDictionary = {
  supply: 'Supply to Aave',
  withdraw: 'Withdraw from Aave',
  borrow: 'Borrow from Aave',
  repay: 'Repay to Aave',
} as const satisfies Record<AvalancheAavePlan['operation'], string>

const StepDictionary = {
  approvalReset: 'Reset approval',
  approval: 'Approve',
  plan: 'Confirm',
} as const satisfies Record<TransactionStep, string>

const RowDictionary = {
  amount: 'Amount',
  to: 'To',
  networkFee: 'Network fee',
  accountSetup: 'Recipient account',
  tokenProgram: 'Token program',
  youPay: 'You pay',
  expected: 'Expected',
  minimum: 'Minimum',
  slippage: 'Slippage',
  deadline: 'Deadline',
  balance: 'Balance',
} as const satisfies Record<string, string>

const NoteDictionary = {
  preview: 'Preview only. This transaction cannot be signed.',
  unverified:
    'Waillet could not match this transaction to your request, so it cannot be signed.',
  noMessage: 'Waillet cannot match this transaction to a typed request.',
  'insufficient-balance': 'Not enough balance for this transaction.',
  'insufficient-avax-for-gas': 'Not enough AVAX to pay the network fee.',
  'gas-estimate-unavailable': 'The network fee could not be estimated.',
} as const satisfies Record<string, string>

export type TransactionBuild = {
  data: Omit<TransactionCardData, 'cardId'>
  requests: SignRequest[]
}

type BuildInput = {
  reply: WalletUiReply
  block: WalletUiBlockOf<'transaction'>
  message: string | null
  addresses: WalletAddresses
  receivedAt: number
}

const solanaSymbol = (plan: SolanaSendPlan) => {
  if (plan.mint === null) return 'SOL'
  if (plan.mint === SolanaMints.USDC) return 'USDC'
  return shortenAddress(plan.mint)
}

const avalancheSymbol = (plan: AvalancheSendPlan) =>
  plan.asset === 'ERC20' && plan.token
    ? shortenAddress(plan.token, 6, 4)
    : plan.asset

const solanaRows = (plan: SolanaSendPlan): SummaryRow[] => [
  {
    label: RowDictionary.amount,
    value: `${formatRawToken(plan.amount, plan.decimals)} ${solanaSymbol(plan)}`,
  },
  { label: RowDictionary.to, value: shortenAddress(plan.recipient) },
  {
    label: RowDictionary.networkFee,
    value: `${formatRawToken(plan.fee, 9)} SOL`,
  },
  ...(plan.createDestination
    ? [
        {
          label: RowDictionary.accountSetup,
          value: `${formatRawToken(plan.rent, 9)} SOL`,
        },
      ]
    : []),
  ...(plan.program === 'token2022'
    ? [{ label: RowDictionary.tokenProgram, value: 'Token-2022' }]
    : []),
]

const avalancheSendRows = (plan: AvalancheSendPlan): SummaryRow[] => [
  {
    label: RowDictionary.amount,
    value: `${formatRawToken(plan.amount, plan.decimals)} ${avalancheSymbol(plan)}`,
  },
  { label: RowDictionary.to, value: shortenAddress(plan.recipient, 6, 4) },
  {
    label: RowDictionary.networkFee,
    value: `${formatRawToken(plan.feeWei, 18)} AVAX`,
  },
]

const swapRows = (plan: AvalancheSwapPlan): SummaryRow[] => [
  {
    label: RowDictionary.youPay,
    value: `${formatRawAmount(BigInt(plan.amountIn), 18)} ${plan.tokenIn}`,
  },
  {
    label: RowDictionary.expected,
    value: `${formatRawAmount(BigInt(plan.expectedOut), TokenDictionary.avalanche[plan.tokenOut].decimals)} ${plan.tokenOut}`,
  },
  {
    label: RowDictionary.minimum,
    value: `${formatRawAmount(BigInt(plan.minOut), TokenDictionary.avalanche[plan.tokenOut].decimals)} ${plan.tokenOut}`,
  },
  { label: RowDictionary.slippage, value: formatBps(plan.slippageBps) },
  { label: RowDictionary.deadline, value: formatUnixTime(plan.deadline) },
]

const aaveRows = (plan: AvalancheAavePlan): SummaryRow[] => [
  {
    label: plan.withdrawAll ? 'Full position' : RowDictionary.amount,
    value: `${formatRawAmount(BigInt(plan.amount), plan.decimals)} ${plan.asset}`,
  },
  ...(plan.withdrawAll
    ? []
    : [
        {
          label:
            plan.operation === 'withdraw' ? 'Supplied' : RowDictionary.balance,
          value: `${formatRawAmount(BigInt(plan.balance), plan.decimals)} ${plan.asset}`,
        },
      ]),
]

const describePlan = (plan: SolanaSendPlan | AvalanchePlan) => {
  if (!('kind' in plan))
    return {
      title: TransactionTitleDictionary['solana-send'],
      rows: solanaRows(plan),
      risk: null,
    }
  if (plan.kind === 'avalanche-send')
    return {
      title: TransactionTitleDictionary[plan.kind],
      rows: avalancheSendRows(plan),
      risk: null,
    }
  if (plan.kind === 'avalanche-swap')
    return {
      title: TransactionTitleDictionary[plan.kind],
      rows: swapRows(plan),
      risk: null,
    }
  return {
    title: plan.withdrawAll
      ? 'Withdraw all from Aave'
      : AaveOperationDictionary[plan.operation],
    rows: aaveRows(plan),
    risk: plan.risk,
  }
}

const preflightNote = (plan: SolanaSendPlan | AvalanchePlan) => {
  if (!('preflight' in plan) || typeof plan.preflight !== 'string') return null
  return plan.preflight in NoteDictionary
    ? NoteDictionary[plan.preflight as keyof typeof NoteDictionary]
    : null
}

const reviewDeadline = (
  reply: WalletUiReply,
  block: WalletUiBlockOf<'transaction'>,
  receivedAt: number
) => {
  const { issuedAt } = reply.ui
  const plan = reply.plan
  const swapDeadline =
    plan !== null && 'kind' in plan && plan.kind === 'avalanche-swap'
      ? plan.deadline
      : Number.POSITIVE_INFINITY
  const end = Math.min(
    block.expiresAt,
    issuedAt + MAX_REVIEW_SECONDS,
    swapDeadline
  )
  return receivedAt + Math.max(0, end - issuedAt) * 1000
}

const scaled = (amount: string, decimals: number) => {
  try {
    return parseDecimalAmount(amount, decimals)
  } catch {
    return null
  }
}

const solanaAssetMatches = (asset: string, plan: SolanaSendPlan) => {
  const upper = asset.toUpperCase()
  if (upper === 'SOL') return plan.mint === null
  if (upper === 'USDC') return plan.mint === SolanaMints.USDC
  return plan.mint === asset
}

const verifySolana = (
  plan: SolanaSendPlan,
  message: string,
  owner: string,
  source: RequestSource
) => {
  const intent = parseSendIntent(message)
  if (!intent) return null
  if (intent.recipient !== plan.recipient) return null
  if (!solanaAssetMatches(intent.asset, plan)) return null
  if (scaled(intent.amount, plan.decimals) !== BigInt(plan.amount)) return null
  return [verifyTransferPlan(plan, owner, source)]
}

const AaveDecimalsDictionary = { USDC: 6, WAVAX: 18 } as const

const avalancheIntent = (
  plan: AvalanchePlan,
  message: string
): AvalanchePlanIntent | null => {
  if (plan.kind === 'avalanche-send') {
    const intent = parseSendIntent(message)
    return intent
      ? {
          kind: plan.kind,
          asset: intent.asset,
          amount: intent.amount,
          recipient: intent.recipient,
        }
      : null
  }
  if (plan.kind === 'avalanche-swap') {
    const intent = parseSwapIntent(message)
    if (!intent) return null
    const amount =
      intent.shareBps === undefined
        ? scaled(intent.amount, 18)
        : { shareBps: intent.shareBps }
    return amount !== null
      ? {
          kind: plan.kind,
          tokenIn: intent.tokenIn,
          tokenOut: intent.tokenOut,
          amount,
          slippageBps: intent.slippageBps,
        }
      : null
  }
  const intent = parseAaveIntent(message)
  const amount = intent
    ? intent.amount === 'all'
      ? 'all'
      : scaled(intent.amount, AaveDecimalsDictionary[intent.asset])
    : null
  return intent && amount !== null
    ? {
        kind: plan.kind,
        operation: intent.operation,
        asset: intent.asset,
        amount,
      }
    : null
}

const verifyRequests = (
  input: BuildInput,
  plan: SolanaSendPlan | AvalanchePlan
): SignRequest[] | null => {
  const { reply, block, message, addresses } = input
  if (message === null) return null
  const source: RequestSource = { type: 'agent', chatSession: reply.session }
  try {
    if (!('kind' in plan))
      return verifySolana(plan, message, addresses.solana, source)
    const intent = avalancheIntent(plan, message)
    if (!intent) return null
    return verifyAvalanchePlan(
      plan,
      addresses.avalanche,
      intent,
      block.steps,
      source
    )
  } catch {
    return null
  }
}

export const buildTransaction = (input: BuildInput): TransactionBuild => {
  const { reply, block, receivedAt } = input
  const plan = reply.plan
  if (plan === null) throw new Error('A transaction block needs a plan')
  const { title, rows, risk } = describePlan(plan)
  const base = {
    kind: block.kind,
    chain: reply.ui.chain,
    title,
    rows,
    risk,
    steps:
      block.steps.length > 1
        ? block.steps.map((step) => StepDictionary[step])
        : [],
    expiresAtMs: reviewDeadline(reply, block, receivedAt),
  }
  if (block.control === 'preview')
    return {
      data: {
        ...base,
        status: 'preview',
        note: preflightNote(plan) ?? NoteDictionary.preview,
      },
      requests: [],
    }
  const requests = verifyRequests(input, plan)
  if (!requests || requests.length === 0)
    return {
      data: {
        ...base,
        status: 'unverified',
        note:
          input.message === null
            ? NoteDictionary.noMessage
            : NoteDictionary.unverified,
      },
      requests: [],
    }
  return { data: { ...base, status: 'ready', note: null }, requests }
}
