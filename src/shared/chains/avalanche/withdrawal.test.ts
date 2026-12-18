import {
  encodeAbiParameters,
  encodeFunctionData,
  maxUint256,
  numberToHex,
  parseAbiParameters,
} from 'viem'

import { reviewRows } from '@/features/ActionReview/lib/reviewRows'
import { buildTransaction } from '@/pages/Home/components/Chat/lib/buildTransaction'
import { AvalancheAddresses } from '@/shared/constants/tokens'
import { walletUiReplySchema } from '@/shared/lib/walletUi'
import type { AvalancheAavePlan } from '@/shared/lib/walletUi'
import sample from '@/shared/lib/walletUi/fixtures/avalanche-aave.json'
import type { EvmAddress } from '@/shared/types/chain'

import { getAvalancheClient, setAvalancheTransport } from './client'
import { AAVE_POOL_ABI, AaveATokens } from './constants'
import { checkAvalanchePlan, verifyAvalanchePlan } from './plans'
import { reviewEvmRequest } from './review'
import { createRpcMock, hexQuantity } from './rpcMock'
import { reviewStamps } from './stamps'
import { matchesWithdrawal } from './withdrawal'

const owner = '0x1111111111111111111111111111111111111111'
const stranger = '0x2222222222222222222222222222222222222222'
const raw = 14999n
const allText = 'can you withdrawal all usdc from my aave account ?'
const exactText = 'withdraw 0.014999 USDC from Aave'
const source = { type: 'agent', chatSession: sample.session } as const
const data = (
  amount: bigint,
  recipient: EvmAddress = owner,
  asset: EvmAddress = AvalancheAddresses.USDC
) =>
  encodeFunctionData({
    abi: AAVE_POOL_ABI,
    functionName: 'withdraw',
    args: [asset, amount, recipient],
  })
const plan = (all = true): AvalancheAavePlan => ({
  kind: 'avalanche-aave',
  operation: 'withdraw',
  asset: 'USDC',
  token: AvalancheAddresses.USDC,
  decimals: 6,
  amount: raw.toString(),
  balance: raw.toString(),
  balanceKind: 'supplied',
  block: 42,
  chainId: 43114,
  from: owner,
  to: AvalancheAddresses.aavePool,
  value: '0x0',
  data: data(all ? maxUint256 : raw),
  approval: null,
  approvalReset: null,
  priceUsd8: '100000000',
  estimatedHealthFloor: null,
  preflight: 'balance-and-risk-checked',
  risk: 'Aave position',
  ...(all && { withdrawAll: true }),
})
const response = (proposal: unknown) => ({
  ...sample,
  plan: proposal,
  ui: {
    ...sample.ui,
    blocks: [sample.ui.blocks[0], { ...sample.ui.blocks[1], steps: ['plan'] }],
  },
})
const build = (message: string, proposal = plan()) => {
  const reply = walletUiReplySchema.parse(response(proposal))
  const block = reply.ui.blocks.find((b) => b.type === 'transaction')
  if (!block) throw new Error('transaction missing')
  return buildTransaction({
    reply,
    block,
    addresses: { avalanche: owner, solana: '' },
    message,
    receivedAt: 0,
  })
}
const request = (all = true) => {
  const [req] = build(all ? allText : exactText, plan(all)).requests
  if (req?.kind !== 'evm.transaction') throw new Error('expected withdrawal')
  return req
}
const rpc = (
  params: {
    balance?: bigint
    avax?: bigint
    price?: bigint
    simulation?: bigint
    collateral?: bigint
    debt?: bigint
    threshold?: bigint
    live?: bigint
    fail?: boolean
  } = {}
) => {
  const {
    balance = raw,
    avax = 10n ** 18n,
    price = 100000000n,
    simulation = raw,
    collateral = 0n,
    debt = 0n,
    threshold = 8000n,
    live = simulation,
    fail = false,
  } = params
  const word = (n: bigint) => numberToHex(n, { size: 32 })
  const mock = createRpcMock({
    eth_blockNumber: () => '0x2a',
    eth_call: ([body, tag]) => {
      const { to, data } = body as { to: string; data: string }
      if (fail) return '0x'
      if (
        data.startsWith('0x70a08231') &&
        to.toLowerCase() === AaveATokens.USDC.toLowerCase()
      )
        return word(balance)
      if (
        data.startsWith('0xb3596f07') &&
        to.toLowerCase() === '0xebd36016b3ed09d4693ed4251c67bd858c3c7c9c'
      )
        return word(price)
      if (to.toLowerCase() !== AvalancheAddresses.aavePool.toLowerCase())
        return '0x'
      if (data.startsWith('0xbf92857c'))
        return encodeAbiParameters(
          parseAbiParameters('uint256,uint256,uint256,uint256,uint256,uint256'),
          [collateral, debt, 0n, threshold, 0n, maxUint256]
        )
      if (data.startsWith('0x69328dec'))
        return word(tag === '0x2a' ? simulation : live)
      return '0x'
    },
    eth_estimateGas: () => hexQuantity(450000n),
    eth_getBalance: () => hexQuantity(avax),
    eth_getTransactionCount: () => hexQuantity(1),
    eth_getBlockByNumber: () => ({
      number: '0x2a',
      hash: '0x' + '11'.repeat(32),
      parentHash: '0x' + '22'.repeat(32),
      timestamp: '0x1',
      baseFeePerGas: hexQuantity(25n * 10n ** 9n),
      gasLimit: '0x1c9c380',
      gasUsed: '0x0',
      transactions: [],
    }),
    eth_maxPriorityFeePerGas: () => hexQuantity(10n ** 9n),
  })
  setAvalancheTransport(mock.transport)
  return mock
}
afterEach(() => setAvalancheTransport(null))

describe('Aave withdrawals', () => {
  it.each([true, false])(
    'blocks an otherwise valid withdrawal without native gas (all %s)',
    async (all) => {
      rpc({ avax: 0n })
      const req = request(all)
      const review = await reviewEvmRequest(req, owner)
      expect(review.status).toBe('wouldFail')
      expect(review.warnings).toContain('insufficientGas')
      expect(reviewStamps.has(req)).toBe(false)
    }
  )

  it.each([
    allText,
    'lets swap all aavausdc to usdc',
    'выведи все USDC из Aave',
  ])('shows verified full position for %s', (text) => {
    const { requests, data: card } = build(text)
    expect(card.status).toBe('ready')
    expect(card.title).toBe('Withdraw all from Aave')
    expect(card.rows).toEqual([
      { label: 'Full position', value: '0.014999 USDC' },
    ])
    expect(requests).toHaveLength(1)
    expect(requests[0]).toMatchObject({
      transaction: {
        to: AvalancheAddresses.aavePool,
        data: data(maxUint256),
        value: '0x0',
      },
    })
    expect(Object.isFrozen(requests[0])).toBe(true)
  })
  it('refuses amount or operation confusion, other recipients, and max sentinel substitution', () => {
    for (const [text, proposal] of [
      [exactText, plan()],
      [allText, plan(false)],
      [allText, { ...plan(), data: data(raw) }],
      [allText, { ...plan(), data: data(maxUint256, stranger) }],
      [exactText, { ...plan(false), data: data(maxUint256) }],
      [
        allText,
        { ...plan(), data: data(maxUint256, owner, AvalancheAddresses.WAVAX) },
      ],
      [allText, { ...plan(), from: stranger }],
      [
        allText,
        {
          ...plan(),
          amount: maxUint256.toString(),
          balance: maxUint256.toString(),
        },
      ],
      ['Aave supply 0.014999 USDC', plan(false)],
      ['withdraw all WAVAX from Aave', plan()],
    ] as const)
      expect(build(text, proposal).requests).toEqual([])
    expect(() =>
      verifyAvalanchePlan(
        plan(),
        owner,
        {
          kind: 'avalanche-aave',
          asset: 'USDC',
          operation: 'withdraw',
          amount: 'all',
        },
        ['plan', 'plan'],
        source
      )
    ).toThrow()
  })
  it.each([
    { operation: 'borrow' },
    { operation: 'supply' },
    { operation: 'repay' },
    { amount: '1' },
    { balanceKind: 'wallet' },
    { approval: sample.plan.approval },
    { approvalReset: sample.plan.approvalReset },
    { withdrawAll: false },
    { preflight: 'approval-required' },
  ])('checks schema %o', (change) => {
    expect(
      walletUiReplySchema.safeParse(response({ ...plan(), ...change })).success
    ).toBe(false)
  })
  it('checks aToken and debt, simulates and shows the full amount in the signing dialog', async () => {
    const mock = rpc()
    const req = request()
    const review = await reviewEvmRequest(req, owner)
    expect(review.status).toBe('ok')
    expect(review.warnings).toEqual([])
    expect(review.effects).toMatchObject([
      { type: 'balance', delta: raw, token: { symbol: 'USDC' }, all: true },
      {
        type: 'balance',
        delta: -raw,
        token: { symbol: 'aAvaUSDC' },
        all: true,
      },
    ])
    expect(reviewRows(review).hero?.value).toBe('All · +0.014999 USDC')
    const pinned = mock.calls.filter(
      (c) => c.method === 'eth_call' && c.params[1] === '0x2a'
    )
    expect(pinned).toHaveLength(4)
    expect(
      pinned.every(
        (c) =>
          JSON.stringify(c.params).includes(owner.slice(2)) ||
          JSON.stringify(c.params).includes('0xb3596f07')
      )
    ).toBe(true)
    expect(mock.calls.some((c) => c.method === 'eth_sendRawTransaction')).toBe(
      false
    )
    rpc({ balance: raw + 100n, simulation: raw + 100n })
    expect(await checkAvalanchePlan(req, getAvalancheClient(), owner)).toBe(
      'planWithdrawalChanged'
    )
  })
  it('rejects copied or foreign requests before calling the RPC', async () => {
    const req = request()
    const { calls } = rpc()
    expect(
      await checkAvalanchePlan({ ...req }, getAvalancheClient(), owner)
    ).toBe('planWithdrawalChanged')
    expect(await checkAvalanchePlan(req, getAvalancheClient(), stranger)).toBe(
      'planWithdrawalChanged'
    )
    expect(calls).toHaveLength(0)
    expect(matchesWithdrawal({ ...req }, raw)).toBe(false)
  })
  it.each([
    [{ balance: 0n }, 'planBalanceTooLow'],
    [{ simulation: 0n }, 'planWithdrawalChanged'],
    [{ balance: raw + 50n, simulation: raw + 50n }, 'planWithdrawalChanged'],
    [{ price: 0n }, 'planWithdrawalUnavailable'],
    [{ threshold: 10001n }, 'planWithdrawalUnavailable'],
    [{ fail: true }, 'planWithdrawalUnavailable'],
    [{ collateral: 100000000n, debt: 70000000n }, 'planWithdrawalRisk'],
  ] as const)('blocks mismatched evidence %o', async (changes, reason) => {
    rpc(changes)
    expect(await reviewEvmRequest(request(), owner)).toMatchObject({
      status: 'wouldFail',
      undeterminedReason: reason,
    })
  })
  it('refuses a failed final live simulation', async () => {
    rpc({ live: 0n })
    expect((await reviewEvmRequest(request(), owner)).status).toBe('wouldFail')
  })
  it('keeps exact withdrawals bounded and handles safe outstanding debt', async () => {
    rpc({ balance: raw + 1000n, collateral: 100000000n, debt: 50000000n })
    const req = request(false)
    expect(req.transaction.data).toBe(data(raw))
    expect(matchesWithdrawal(req, raw + 1n)).toBe(false)
    expect((await reviewEvmRequest(req, owner)).status).toBe('ok')
  })
  it('allows small accrued interest only for explicit full redemptions', async () => {
    rpc({ balance: raw + 1n, simulation: raw + 1n })
    expect((await reviewEvmRequest(request(), owner)).status).toBe('ok')
  })
})
