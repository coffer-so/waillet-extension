import { encodeAbiParameters, numberToHex, parseAbiParameters } from 'viem'

import type { AvalancheSwapPlan } from '@/shared/lib/walletUi'
import fixture from '@/shared/lib/walletUi/fixtures/avalanche-swap.json'

import { createAvalancheClient } from './client'
import {
  AvalanchePlanMismatchError,
  checkAvalanchePlan,
  verifyAvalanchePlan,
} from './plans'
import { createRpcMock } from './rpcMock'
import type { RpcHandler } from './rpcMock'

const owner = '0x1111111111111111111111111111111111111111'
const now = 1_700_000_000_000
const amount = 10n ** 18n
const quoted = 20_000_000n
const makePlan = (wrapped = false): AvalancheSwapPlan => ({
  ...(fixture.plan as AvalancheSwapPlan),
  tokenIn: wrapped ? 'WAVAX' : 'AVAX',
  value: wrapped ? '0x0' : fixture.plan.value,
  preflight: 'gas-estimated',
  gasEstimate: '0x22000',
  balance: (2n * amount).toString(),
})

const swap = (plan = makePlan()) => {
  const [request] = verifyAvalanchePlan(
    plan,
    plan.from,
    {
      kind: 'avalanche-swap',
      tokenIn: plan.tokenIn,
      tokenOut: plan.tokenOut,
      amount,
      slippageBps: plan.slippageBps,
    },
    ['plan'],
    { type: 'agent', chatSession: fixture.session }
  )
  if (request?.kind !== 'evm.transaction')
    throw new Error('Expected swap transaction')
  return request
}

const result = (out = quoted, sqrt = 10_000_000_000n, gas = 78000n) =>
  encodeAbiParameters(parseAbiParameters('uint256, uint160, uint32, uint256'), [
    out,
    sqrt,
    0,
    gas,
  ])

const mock = (handler: RpcHandler) => {
  const { calls, transport } = createRpcMock({ eth_call: handler })
  return { calls, client: createAvalancheClient(transport) }
}

describe('Avalanche swap verification', () => {
  beforeEach(() => {
    vi.spyOn(Date, 'now').mockReturnValue(now)
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('pins the backend-compatible WAVAX/USDC exact-input call for native AVAX', async () => {
    const plan = makePlan()
    const request = swap(plan)
    const { client, calls } = mock(() => result())
    plan.expectedOut = '1'
    plan.deadline = 1
    expect(Object.isFrozen(request)).toBe(true)
    expect(Object.isFrozen(request.transaction)).toBe(true)
    expect(await checkAvalanchePlan(request, client, owner)).toBeNull()
    expect(calls).toHaveLength(1)
    const { to, data } = calls[0]?.params[0] as { to: string; data: string }
    expect(to.toLowerCase()).toBe('0xbe0f5544ec67e9b3b2d979aaa43f18fd87e6257f')
    expect(data.toLowerCase()).toBe(
      '0xc6a5026a' +
        'b31f66aa3c1e785363f0875a1b74e27b85fd66c7'.padStart(64, '0') +
        'b97ef9ef8734c71904d8002f8b6bc66dd9c48a6e'.padStart(64, '0') +
        amount.toString(16).padStart(64, '0') +
        '1f4'.padStart(64, '0') +
        '0'.repeat(64)
    )
    expect(calls[0]?.params[1]).toBe('latest')
    expect(await checkAvalanchePlan({ ...request }, client, owner)).toBe(
      'planQuoteUnavailable'
    )
  })

  it.each([amount, amount - 1n, null])(
    'requires WAVAX allowance at signing (%s)',
    async (allowance) => {
      const { client, calls } = mock(([input]) => {
        if ((input as { data: string }).data.startsWith('0xc6a5026a'))
          return result()
        return allowance === null ? '0x' : numberToHex(allowance, { size: 32 })
      })
      expect(
        await checkAvalanchePlan(swap(makePlan(true)), client, owner)
      ).toBe(allowance === amount ? null : 'planAllowanceMissing')
      expect(calls).toHaveLength(2)
      const { to, data } = calls[1]?.params[0] as { to: string; data: string }
      expect(to.toLowerCase()).toBe(
        '0xb31f66aa3c1e785363f0875a1b74e27b85fd66c7'
      )
      expect(data.toLowerCase()).toBe(
        '0xdd62ed3e' +
          '1'.repeat(40).padStart(64, '0') +
          'bb00ff08d01d300023c629e8ffffcb65a5a578ce'.padStart(64, '0')
      )
    }
  )

  it.each([false, true])(
    'fails closed if the quote moves after review (wrapped %s)',
    async (wrapped) => {
      let out = quoted
      const { client } = mock(([input]) =>
        (input as { data: string }).data.startsWith('0xc6a5026a')
          ? result(out)
          : numberToHex(amount, { size: 32 })
      )
      const request = swap(makePlan(wrapped))
      expect(await checkAvalanchePlan(request, client, owner)).toBeNull()
      out += 100_000n
      expect(await checkAvalanchePlan(request, client, owner)).toBe(
        'planQuoteMismatch'
      )
    }
  )

  it.each([
    [19_950_000n, 'planQuoteMismatch'],
    [19_951_000n, null],
    [20_050_000n, null],
    [20_051_000n, 'planQuoteMismatch'],
  ] as const)(
    'checks a 25 bps bound against a live quote of %s',
    async (out, reason) => {
      expect(
        await checkAvalanchePlan(swap(), mock(() => result(out)).client, owner)
      ).toBe(reason)
    }
  )

  it.each([
    '0x',
    result(0n),
    result(quoted, 4_295_128_740n),
    result(quoted, 10_000_000_000n, 0n),
  ])(
    'rejects missing, zero, partial and malformed quote results',
    async (reply) => {
      expect(
        await checkAvalanchePlan(swap(), mock(() => reply).client, owner)
      ).toBe('planQuoteUnavailable')
    }
  )

  it.each([now - 1000, now + 120_000])(
    'rejects expired or excessively distant deadlines at %s',
    async (time) => {
      const request = swap()
      vi.mocked(Date.now).mockReturnValue(time)
      const { client, calls } = mock(() => result())
      expect(await checkAvalanchePlan(request, client, owner)).toBe(
        'planQuoteExpired'
      )
      expect(calls).toHaveLength(0)
    }
  )

  it('rejects a deadline that expires during verification', async () => {
    const { client } = mock(() => {
      vi.mocked(Date.now).mockReturnValue(now + 120000)
      return result()
    })
    expect(await checkAvalanchePlan(swap(), client, owner)).toBe(
      'planQuoteExpired'
    )
  })

  it.each([
    { slippageBps: 501 },
    { slippageBps: -1 },
    { slippageBps: 1.5 },
    { minOut: '19899999' },
    { expectedOut: '0', minOut: '0' },
    { data: '0x' },
    { from: '0x0000000000000000000000000000000000000002' },
  ])('rejects invalid swap details before checking RPC', (patch) => {
    expect(() => swap({ ...makePlan(), ...patch })).toThrow(
      AvalanchePlanMismatchError
    )
  })
})
