import type { Review, SignRequest } from '@/shared/types/review'

import { ReviewCopyDictionary } from '../constants'

import { reviewRows } from './reviewRows'

const usdc = {
  chain: 'avalanche',
  id: '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E',
  symbol: 'USDC',
  decimals: 6,
} as const

const pool = '0x794a61358D6845594F94dc1DB02A252b5b4814aD'

const agentRequest: SignRequest = {
  kind: 'evm.transaction',
  source: { type: 'agent', chatSession: 'chat-1' },
  transaction: { to: pool, data: '0x' },
}

const createReview = (overrides: Partial<Review> = {}): Review => ({
  request: agentRequest,
  status: 'ok',
  effects: [{ type: 'balance', token: usdc, delta: -20_000_000n }],
  warnings: [],
  fee: {
    chain: 'avalanche',
    id: 'native',
    symbol: 'AVAX',
    decimals: 18,
    raw: 21_000_000_000_000n,
  },
  counterparty: pool,
  undeterminedReason: null,
  reviewedAt: Date.now(),
  ...overrides,
})

describe('reviewRows', () => {
  it('puts the first balance effect in the hero and lists fee, network and parties', () => {
    const { hero, rows } = reviewRows(createReview())

    expect(hero).toEqual({ value: '-20 USDC', tone: 'negative' })
    expect(rows).toEqual([
      { label: ReviewCopyDictionary.networkFee, value: '0.000021 AVAX' },
      { label: ReviewCopyDictionary.network, value: 'Avalanche' },
      { label: ReviewCopyDictionary.requestedBy, value: 'CWallet agent' },
      { label: ReviewCopyDictionary.interactsWith, value: '0x79…14aD' },
    ])
  })

  it('lists further balance effects with their sign', () => {
    const { rows } = reviewRows(
      createReview({
        effects: [
          { type: 'balance', token: usdc, delta: -20_000_000n },
          {
            type: 'balance',
            token: { ...usdc, symbol: 'aUSDC' },
            delta: 20_000_000n,
          },
        ],
      })
    )

    expect(rows[0]).toEqual({
      label: ReviewCopyDictionary.youReceive,
      value: '+20 aUSDC',
      tone: 'positive',
    })
  })

  it('shows approvals with spender and marks unlimited ones as a warning', () => {
    const { hero, rows } = reviewRows(
      createReview({
        effects: [
          {
            type: 'approval',
            token: usdc,
            spender: pool,
            amount: 'unlimited',
          },
          { type: 'approval', token: usdc, spender: pool, amount: 2n ** 255n },
          { type: 'approval', token: usdc, spender: pool, amount: 5_000_000n },
        ],
      })
    )

    expect(hero).toBeNull()
    expect(rows.slice(0, 6)).toEqual([
      { label: 'Approve USDC', value: 'Unlimited', tone: 'warning' },
      { label: ReviewCopyDictionary.spender, value: '0x79…14aD' },
      { label: 'Approve USDC', value: 'Unlimited', tone: 'warning' },
      { label: ReviewCopyDictionary.spender, value: '0x79…14aD' },
      { label: 'Approve USDC', value: '5 USDC' },
      { label: ReviewCopyDictionary.spender, value: '0x79…14aD' },
    ])
  })

  it('names the dApp origin and hides a counterparty equal to it', () => {
    const origin = 'https://app.example'
    const { rows } = reviewRows(
      createReview({
        request: {
          kind: 'solana.message',
          source: { type: 'dapp', origin, requestId: 'r1' },
          message: 'aGk=',
        },
        effects: [],
        fee: null,
        counterparty: origin,
      })
    )

    expect(rows).toEqual([
      { label: ReviewCopyDictionary.network, value: 'Solana' },
      { label: ReviewCopyDictionary.requestedBy, value: origin },
    ])
  })
})
