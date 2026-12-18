import { ChainDictionary } from '@/shared/config/chains'
import type { Effect, Review } from '@/shared/types/review'
import { formatRawAmount } from '@/shared/utils/amount'
import { formatSignedDelta, formatTokenAmount } from '@/shared/utils/format'

import { KnownContractDictionary, ReviewCopyDictionary } from '../constants'

import { requestChain } from './requestChain'

type Tone = 'default' | 'positive' | 'negative' | 'warning'

export type ReviewRow = {
  label: string
  value: string
  tone?: Tone
  address?: true
  name?: string
}

export type ReviewHero = { value: string; tone: Tone }

const UNLIMITED_FROM = 2n ** 255n
const FEE_DIGITS = 6

type BalanceEffect = Extract<Effect, { type: 'balance' }>
type ApprovalEffect = Extract<Effect, { type: 'approval' }>

const knownContract = (address: string) =>
  Object.entries(KnownContractDictionary).find(
    ([known]) => known.toLowerCase() === address.toLowerCase()
  )?.[1]

const addressRow = (label: string, address: string): ReviewRow => {
  const name = knownContract(address)
  return name
    ? { label, value: address, address: true, name }
    : { label, value: address, address: true }
}

const isTransfer = (effects: Effect[]) =>
  effects.some((effect) => effect.type === 'balance' && effect.delta < 0n) &&
  effects.every((effect) => effect.type === 'balance' && effect.delta <= 0n)

const balanceTone = (effect: BalanceEffect): Tone =>
  effect.delta < 0n ? 'negative' : 'positive'

const balanceRow = (effect: BalanceEffect): ReviewRow => ({
  label:
    effect.delta < 0n
      ? ReviewCopyDictionary.youSend
      : ReviewCopyDictionary.youReceive,
  value: effect.all
    ? `All · ${effect.delta > 0n ? '+' : ''}${formatRawAmount(effect.delta, effect.token.decimals)} ${effect.token.symbol}`
    : formatSignedDelta(
        effect.delta,
        effect.token.decimals,
        effect.token.symbol
      ),
  tone: balanceTone(effect),
})

const approvalRows = (effect: ApprovalEffect): ReviewRow[] => {
  const { token, spender, amount } = effect
  const label = `${ReviewCopyDictionary.approve} ${token.symbol}`
  const spenderRow = addressRow(ReviewCopyDictionary.spender, spender)
  if (amount === 'unlimited' || amount >= UNLIMITED_FROM) {
    return [
      { label, value: ReviewCopyDictionary.unlimited, tone: 'warning' },
      spenderRow,
    ]
  }
  return [
    {
      label,
      value: `${formatTokenAmount(amount, token.decimals)} ${token.symbol}`,
    },
    spenderRow,
  ]
}

const effectRows = (effect: Effect) =>
  effect.type === 'balance' ? [balanceRow(effect)] : approvalRows(effect)

const partyRows = (review: Review): ReviewRow[] => {
  const { source } = review.request
  const origin = source.type === 'dapp' ? source.origin : null
  const rows: ReviewRow[] = [
    {
      label: ReviewCopyDictionary.requestedBy,
      value: origin ?? ReviewCopyDictionary.agent,
    },
  ]
  if (review.counterparty && review.counterparty !== origin) {
    const label = isTransfer(review.effects)
      ? ReviewCopyDictionary.to
      : ReviewCopyDictionary.interactsWith
    rows.push(addressRow(label, review.counterparty))
  }
  return rows
}

export const reviewRows = (review: Review) => {
  const heroIndex = review.effects.findIndex(
    (effect) => effect.type === 'balance'
  )
  const heroEffect = review.effects[heroIndex]
  const hero: ReviewHero | null =
    heroEffect?.type === 'balance'
      ? { value: balanceRow(heroEffect).value, tone: balanceTone(heroEffect) }
      : null
  const rows: ReviewRow[] = review.effects
    .filter((_, index) => index !== heroIndex)
    .flatMap(effectRows)
  if (review.fee) {
    const { raw, decimals, symbol } = review.fee
    rows.push({
      label: ReviewCopyDictionary.networkFee,
      value: `${formatTokenAmount(raw, decimals, FEE_DIGITS)} ${symbol}`,
    })
  }
  rows.push({
    label: ReviewCopyDictionary.network,
    value: ChainDictionary[requestChain(review.request)].label,
  })
  return { hero, rows: [...rows, ...partyRows(review)] }
}
