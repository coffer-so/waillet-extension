import { encodeAbiParameters, numberToHex, parseAbiParameters } from 'viem'

import { buildTransaction } from '@/pages/Home/components/Chat/lib/buildTransaction'
import { parseSwapIntent } from '@/pages/Home/components/Chat/lib/parseIntent'
import {
  AVALANCHE_POOL_FEES,
  AvalancheAddresses,
} from '@/shared/constants/tokens'
import { walletUiReplySchema } from '@/shared/lib/walletUi'
import type { AvalancheSwapPlan } from '@/shared/lib/walletUi'
import fixture from '@/shared/lib/walletUi/fixtures/avalanche-swap.json'

import { createAvalancheClient, setAvalancheTransport } from './client'
import { checkAvalanchePlan } from './plans'
import { reviewEvmRequest } from './review'
import { createRpcMock, hexQuantity } from './rpcMock'
import { reviewStamps } from './stamps'

const now = 1_700_000_000_000
const owner = '0x1111111111111111111111111111111111111111'
const unit = 10n ** 18n
const reserve = unit / 50n
const word = (n: number) => n.toString(16).padStart(64, '0')
const route = (
  tokenOut: AvalancheSwapPlan['tokenOut'] = 'USDT',
  fee: NonNullable<AvalancheSwapPlan['fee']> = 3000,
  balance = unit + reserve
): AvalancheSwapPlan => ({
  ...(fixture.plan as AvalancheSwapPlan),
  tokenOut,
  fee,
  data: fixture.plan.data
    .replace(
      AvalancheAddresses.USDC.slice(2).toLowerCase(),
      AvalancheAddresses[tokenOut].slice(2).toLowerCase()
    )
    .replace(word(500), word(fee)),
  preflight: 'gas-estimated',
  gasEstimate: '0x22000',
  balance: balance.toString(),
})

const review = (message: string, plan = route()) => {
  const reply = walletUiReplySchema.parse({
    ...fixture,
    plan,
    ui: {
      ...fixture.ui,
      blocks: [
        fixture.ui.blocks[0],
        { ...fixture.ui.blocks[1], control: 'review' },
      ],
    },
  })
  const block = reply.ui.blocks.find((b) => b.type === 'transaction')
  if (!block || block.type !== 'transaction')
    throw new Error('Missing transaction')
  return buildTransaction({
    reply,
    block,
    addresses: {
      solana: '',
      avalanche: owner,
    },
    message,
    receivedAt: now,
  })
}

const quote = (amount = 20_000_000n, sqrt = 10_000_000_000n) =>
  encodeAbiParameters(parseAbiParameters('uint256, uint160, uint32, uint256'), [
    amount,
    sqrt,
    0,
    78000n,
  ])

const check = async (
  message: string,
  plan: AvalancheSwapPlan,
  live = BigInt(plan.balance),
  pool: (fee: number) => string = () => quote()
) => {
  const {
    requests: [request],
  } = review(message, plan)
  if (!request) throw new Error('Missing request')
  const queried: number[] = []
  const { transport } = createRpcMock({
    eth_getBalance: () => hexQuantity(live),
    eth_call: ([input]) => {
      const { data } = input as { data: string }
      if (data.startsWith('0x70a08231')) return numberToHex(live, { size: 32 })
      if (data.startsWith('0xdd62ed3e')) return numberToHex(unit, { size: 32 })
      if (
        !data.startsWith('0xc6a5026a') ||
        data.slice(98, 138).toLowerCase() !==
          AvalancheAddresses[plan.tokenOut].slice(2).toLowerCase()
      )
        return '0x'
      const fee = parseInt(data.slice(202, 266), 16)
      queried.push(fee)
      return pool(fee)
    },
  })
  const reason = await checkAvalanchePlan(
    request,
    createAvalancheClient(transport),
    owner
  )
  expect(queried.sort((a, b) => a - b)).toEqual(AVALANCHE_POOL_FEES)
  return reason
}

describe('Avalanche swap routes from chat to review', () => {
  beforeEach(() => {
    vi.spyOn(Date, 'now').mockReturnValue(now)
  })
  afterEach(() => {
    setAvalancheTransport(null)
    vi.restoreAllMocks()
  })

  it('refuses an account switch before calling the quoter', async () => {
    const [request] = review('swap 1 AVAX to USDT').requests
    if (!request) throw new Error('Missing request')
    const { calls, transport } = createRpcMock({})
    expect(
      await checkAvalanchePlan(
        request,
        createAvalancheClient(transport),
        '0x2222222222222222222222222222222222222222'
      )
    ).toBe('swapToAnotherAccount')
    expect(calls).toHaveLength(0)
  })

  it.each(['AVAX', 'WAVAX'] as const)(
    'does not stamp a %s swap if AVAX falls one wei short of gas',
    async (tokenIn) => {
      const plan = route()
      plan.tokenIn = tokenIn
      const value = tokenIn === 'AVAX' ? unit : 0n
      plan.value = hexQuantity(value)
      const [request] = review('swap 1 ' + tokenIn + ' to USDT', plan).requests
      if (!request) throw new Error('Missing request')
      const gas = 50000n
      const fee = gas * 31_000_000_000n
      let balance = value + fee
      const { transport } = createRpcMock({
        eth_call: ([input]) => {
          const { data } = input as { data: string }
          if (data.startsWith('0xc6a5026a')) return quote()
          if (data.startsWith('0xdd62ed3e'))
            return numberToHex(unit, { size: 32 })
          return '0x'
        },
        eth_estimateGas: () => hexQuantity(gas),
        eth_getBlockByNumber: () => ({
          number: '0x1',
          timestamp: '0x1',
          baseFeePerGas: hexQuantity(25_000_000_000n),
          gasLimit: '0x1c9c380',
          gasUsed: '0x0',
          transactions: [],
        }),
        eth_maxPriorityFeePerGas: () => hexQuantity(1_000_000_000n),
        eth_getBalance: () => hexQuantity(balance),
        eth_getTransactionCount: () => hexQuantity(7),
      })
      setAvalancheTransport(transport)
      expect((await reviewEvmRequest(request, owner)).status).toBe('ok')
      expect(reviewStamps.has(request)).toBe(true)
      balance -= 1n
      const denied = await reviewEvmRequest(request, owner)
      expect(denied.status).toBe('wouldFail')
      expect(denied.warnings).toContain('insufficientGas')
      expect(reviewStamps.has(request)).toBe(false)
    }
  )

  it.each([
    [131, 50, 131],
    [2, 50, 2],
    [200, 50, 199],
    [131, 0, 131],
    [131, 500, 125],
  ])('rounds %s sat at %s bps up to %s sat', async (amount, bps, min) => {
    const plan = route('BTC.b')
    const message = 'swap 1 AVAX to BTC.b with ' + bps / 100 + '% slippage'
    plan.expectedOut = String(amount)
    plan.slippageBps = bps
    plan.minOut = String(min)
    plan.data = plan.data.replace(word(19_900_000), word(min))
    expect(
      await check(message, plan, undefined, () => quote(BigInt(amount)))
    ).toBeNull()
    const bad = {
      ...plan,
      minOut: String(min - 1),
      data: plan.data.replace(word(min), word(min - 1)),
    }
    expect(review(message, bad).requests).toEqual([])
  })

  it.each([
    ['USDC', 100, '20', '19.9'],
    ['USDT', 500, '20', '19.9'],
    ['BTC.b', 3000, '0.2', '0.199'],
    ['WETH.e', 10000, '0.00000000002', '0.0000000000199'],
  ] as const)(
    'checks the exact output and units of %s at %s',
    async (asset, fee, expected, minimum) => {
      const plan = route(asset, fee)
      const message = 'can you swap 1 AVAX to ' + asset + '?'
      const { data } = review(message, plan)
      expect(data.status).toBe('ready')
      expect(data.rows).toContainEqual({
        label: 'Expected',
        value: expected + ' ' + asset,
      })
      expect(data.rows).toContainEqual({
        label: 'Minimum',
        value: minimum + ' ' + asset,
      })
      expect(
        await check(message, plan, undefined, (tier) =>
          tier === fee ? quote() : '0x'
        )
      ).toBeNull()
    }
  )

  it.each([
    ['lets swap all my AVAX for USDT', 1n],
    ['обменяй всё AVAX на USDT', 1n],
    ['swap max AVAX -> USDT on avalanche', 1n],
    ['давай свапнем половину AVAX на USDT', 2n],
    ['swap 25% of my AVAX into USDT', 4n],
    ['swap 25% AVAX for USDT', 4n],
  ] as const)(
    'checks the fraction after reserving gas for %s',
    async (message, n) => {
      const balance = unit * n + reserve
      const plan = route('USDT', 3000, balance)
      expect(await check(message, plan)).toBeNull()
      expect(await check(message, plan, balance + n)).toBe(
        'planSwapBalanceChanged'
      )
      expect(
        review(message, { ...plan, balance: (balance - n).toString() }).requests
      ).toEqual([])
    }
  )

  it('checks WAVAX fractions against the token balance without withholding native gas', async () => {
    const plan = {
      ...route('USDT', 3000, unit),
      tokenIn: 'WAVAX' as const,
      value: '0x0',
    }
    const message = 'swap all WAVAX to USDT'
    expect(await check(message, plan)).toBeNull()
    expect(await check(message, plan, unit + reserve)).toBe(
      'planSwapBalanceChanged'
    )
  })

  it('rejects routes with a better live tier, an absent selected tier or a partial reverse swap', async () => {
    const message = 'swap 1 AVAX to USDT'
    const plan = route()
    expect(
      await check(message, plan, undefined, (fee) =>
        fee === 100 ? quote(21_000_000n) : quote()
      )
    ).toBe('planQuoteMismatch')
    expect(
      await check(message, plan, undefined, (fee) =>
        fee === plan.fee ? '0x' : quote()
      )
    ).toBe('planQuoteUnavailable')
    expect(
      await check(message, plan, undefined, () =>
        quote(20_000_000n, 1461446703485210103287273052203988822378723970341n)
      )
    ).toBe('planQuoteUnavailable')
  })

  it('rejects output, fee, recipient and amount substitutions', () => {
    const plan = route()
    const message = 'swap 1 AVAX to USDT'
    expect(review('swap 1 AVAX to USDC').requests).toEqual([])
    expect(review('swap 2 AVAX to USDT').requests).toEqual([])
    expect(review(message, { ...plan, fee: 500 }).requests).toEqual([])
    expect(
      review(message, { ...plan, data: route('USDC').data }).requests
    ).toEqual([])
    expect(
      review(message, {
        ...plan,
        data: plan.data.replace('1'.repeat(40), '2'.repeat(40)),
      }).requests
    ).toEqual([])
  })

  it.each([undefined, null, 2500, '500'])(
    'rejects missing or invalid non-legacy fee %s',
    (fee) => {
      expect(
        walletUiReplySchema.safeParse({ ...fixture, plan: { ...route(), fee } })
          .success
      ).toBe(false)
    }
  )

  it.each([
    'cambia 0,01 AVAX por USDT',
    'échange 0,01 AVAX contre USDT',
    'troque 0,01 AVAX por USDT',
    'tausche 0,01 AVAX gegen USDT',
    'bitte tausche 0,01 AVAX gegen USDT',
    'por favor cambia 0,01 AVAX por USDT',
    's’il te plaît échange 0,01 AVAX contre USDT',
    'would you please swap 0.01 AVAX for USDT?',
    'я хочу обменять 0,01 AVAX на USDT',
  ])('binds a translated instruction %s', (message) => {
    expect(parseSwapIntent(message)).toEqual({
      kind: 'swap',
      tokenIn: 'AVAX',
      tokenOut: 'USDT',
      amount: '0.01',
      slippageBps: 50,
    })
  })

  it('accepts a comma decimal and binds exact slippage', () => {
    expect(
      parseSwapIntent('обменяй 0,5 AVAX на WETH.e с проскальзыванием 1,25%')
    ).toEqual({
      kind: 'swap',
      tokenIn: 'AVAX',
      tokenOut: 'WETH.e',
      amount: '0.5',
      slippageBps: 125,
    })
  })
  it.each([
    'do not swap 1 AVAX to USDT',
    'no cambies 0,01 AVAX por USDT',
    'ne échange pas 0,01 AVAX contre USDT',
    'não troque 0,01 AVAX por USDT',
    'tausche 0,01 AVAX nicht gegen USDT',
    'swap 1 AVAX to USDT and send 1 AVAX',
    'swap 1 AVAX to BTC',
    'swap 1 AVAX to ETH',
    'swap 1 AVAX to USDC.e',
    'swap 1 AVAX to native BTC.b',
    'swap 1 AVAX to USDT on Ethereum',
    'swap 1 AVAX to USDT with 5.01% slippage',
    'swap 0% AVAX to USDT',
    'swap 101% AVAX to USDT',
    'swap 0.0000000000000000001 AVAX to USDT',
  ])('refuses ambiguous or unsupported input %s', (text) => {
    expect(parseSwapIntent(text)).toBeNull()
  })
})
