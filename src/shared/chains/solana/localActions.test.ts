import type { SignRequest } from '@/shared/types/review'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { solanaAdapter } from './adapter'

const builders = vi.hoisted(() => ({
  kamino: vi.fn(),
  jupiter: vi.fn(),
  swap: vi.fn(),
  liquidity: vi.fn(),
  create: vi.fn(),
}))
vi.mock('./kamino', () => ({ buildKamino: builders.kamino }))
vi.mock('./jupiterSwap', () => ({ buildJupiterSwap: builders.jupiter }))
vi.mock('./cofferSwap', () => ({ buildCofferSwap: builders.swap }))
vi.mock('./cofferLiquidity', () => ({
  buildCofferLiquidity: builders.liquidity,
}))
vi.mock('./cofferCreate', () => ({
  buildCofferCreate: builders.create,
  getCreatedLpMint: vi.fn(),
}))

const owner = TEST_ADDRESSES.solana
const step = (transaction: string): SignRequest => ({
  kind: 'solana.transaction',
  source: { type: 'agent', chatSession: '' },
  transaction,
  submit: true,
})

describe('Solana local action dispatcher', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it.each(['supply', 'borrow', 'repay', 'withdraw'] as const)(
    'passes the Kamino %s operation and decimal amount to the wallet builder',
    async (op) => {
      const inputs = { asset: 'USDC', amount: '2.010001' } as const
      const requests = [step('kamino')]
      builders.kamino.mockResolvedValueOnce(requests)
      const built = await solanaAdapter.buildAction(
        { family: 'kamino', op, ...inputs },
        owner
      )
      expect(builders.kamino).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ operation: op, ...inputs }),
        owner
      )
      expect(built).toBe(requests)
    }
  )

  it.each(['coffer', 'jupiter'] as const)(
    'routes a %s swap without changing the pair or slippage',
    async (family) => {
      const fields = {
        tokenIn: 'SOL',
        tokenOut: 'USDC',
        amount: '1.001',
        slippageBps: 37,
      }
      const builder = family === 'coffer' ? builders.swap : builders.jupiter
      const other = family === 'coffer' ? builders.jupiter : builders.swap
      const requests = [step(family)]
      builder.mockResolvedValueOnce(requests)
      const built = await solanaAdapter.buildAction(
        { family, op: 'swap', ...fields },
        owner
      )
      expect(builder).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining(fields),
        owner
      )
      expect(other).not.toHaveBeenCalled()
      expect(built).toBe(requests)
    }
  )

  it.each([
    ['add', 'deposit'],
    ['remove', 'withdraw'],
  ] as const)(
    'maps Coffer %s to %s in the selected pool',
    async (op, operation) => {
      const inputs = {
        asset: 'USDC',
        amount: '4.75',
        pool: '6NjpZAqu5BHnNf9xMKgesVS6WBGE4ZLT8DvrdsGCjLg5',
      }
      const requests = [step(operation)]
      builders.liquidity.mockResolvedValueOnce(requests)
      const built = await solanaAdapter.buildAction(
        { family: 'coffer', op, ...inputs },
        owner
      )
      expect(builders.liquidity).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ operation, ...inputs }),
        owner
      )
      expect(built).toBe(requests)
    }
  )

  it('passes only the two decimal inputs to the strict Coffer factory and preserves step identity', async () => {
    const amounts = { sol: '1.01', usdc: '56.75' }
    const requests = [step('wrap'), step('create-and-seed')]
    builders.create.mockResolvedValueOnce(requests)
    const built = await solanaAdapter.buildAction(
      { family: 'coffer', op: 'create', ...amounts },
      owner
    )
    expect(builders.create.mock.calls).toStrictEqual([[amounts, owner]])
    expect(built).toBe(requests)
    expect(builders.liquidity).not.toHaveBeenCalled()
  })

  it('rejects another chain’s LP action without invoking any Solana builder', async () => {
    await expect(
      solanaAdapter.buildAction(
        { family: 'avalanche', op: 'lp', wavax: '1', usdc: '2' },
        owner
      )
    ).rejects.toThrow('Unsupported action')
    for (const builder of Object.values(builders))
      expect(builder).not.toHaveBeenCalled()
  })
})
