import { PublicKey } from '@solana/web3.js'

import { SolanaMints } from '@/shared/constants/tokens'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { getSolanaBalances } from './balances'
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from './constants'
import { createMockConnection, fixtureAddress } from './testFixtures'

const owner = TEST_ADDRESSES.solana
const token2022Mint = fixtureAddress(31)

const parsedAccount = (mint: string, amount: string, decimals: number) => ({
  pubkey: new PublicKey(fixtureAddress(amount.length + decimals)),
  account: {
    executable: false,
    lamports: 2_039_280,
    owner: TOKEN_PROGRAM_ID,
    data: {
      program: 'spl-token',
      space: 165,
      parsed: {
        type: 'account',
        info: { mint, owner, tokenAmount: { amount, decimals } },
      },
    },
  },
})

const tokenAccounts = (
  byProgram: Record<string, ReturnType<typeof parsedAccount>[]>
) =>
  vi.fn(async (_owner: PublicKey, filter: { programId: PublicKey }) => ({
    context: { slot: 1 },
    value: byProgram[filter.programId.toBase58()] ?? [],
  }))

describe('getSolanaBalances', () => {
  it('aggregates SOL, SPL and Token-2022 accounts per mint', async () => {
    const { connection } = createMockConnection({
      getBalance: vi.fn().mockResolvedValue(1_500_000_000),
      getParsedTokenAccountsByOwner: tokenAccounts({
        [TOKEN_PROGRAM_ID.toBase58()]: [
          parsedAccount(SolanaMints.USDC, '40000000', 6),
          parsedAccount(SolanaMints.USDC, '2000000', 6),
        ],
        [TOKEN_2022_PROGRAM_ID.toBase58()]: [
          parsedAccount(token2022Mint, '123456789', 8),
        ],
      }),
    })

    const result = await getSolanaBalances(owner, connection)

    expect(result).toEqual({
      status: 'ok',
      balances: [
        {
          chain: 'solana',
          id: 'native',
          symbol: 'SOL',
          decimals: 9,
          raw: 1_500_000_000n,
        },
        {
          chain: 'solana',
          id: SolanaMints.USDC,
          symbol: 'USDC',
          decimals: 6,
          raw: 42_000_000n,
        },
        {
          chain: 'solana',
          id: token2022Mint,
          symbol: `${token2022Mint.slice(0, 4)}…${token2022Mint.slice(-4)}`,
          decimals: 8,
          raw: 123_456_789n,
        },
      ],
    })
  })

  it('reports unavailable instead of zero balances when the RPC throws', async () => {
    const { connection } = createMockConnection({
      getBalance: vi.fn().mockRejectedValue(new Error('429 Too Many Requests')),
      getParsedTokenAccountsByOwner: tokenAccounts({}),
    })

    const result = await getSolanaBalances(owner, connection)

    expect(result).toEqual({ status: 'unavailable', reason: 'rpcUnavailable' })
  })

  it('reports wrongNetwork when the genesis hash differs', async () => {
    const getBalance = vi.fn().mockResolvedValue(1)
    const { connection } = createMockConnection({
      getGenesisHash: vi.fn().mockResolvedValue('devnetGenesis'),
      getBalance,
      getParsedTokenAccountsByOwner: tokenAccounts({}),
    })

    const result = await getSolanaBalances(owner, connection)

    expect(result).toEqual({ status: 'unavailable', reason: 'wrongNetwork' })
    expect(getBalance).not.toHaveBeenCalled()
  })

  it('reports unavailable for malformed token account data', async () => {
    const { connection } = createMockConnection({
      getBalance: vi.fn().mockResolvedValue(1),
      getParsedTokenAccountsByOwner: tokenAccounts({
        [TOKEN_PROGRAM_ID.toBase58()]: [
          parsedAccount(SolanaMints.USDC, 'not-a-number', 6),
        ],
      }),
    })

    const result = await getSolanaBalances(owner, connection)

    expect(result).toEqual({ status: 'unavailable', reason: 'rpcUnavailable' })
  })
})
