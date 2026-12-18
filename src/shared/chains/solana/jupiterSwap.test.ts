import {
  Connection,
  PublicKey,
  SystemInstruction,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'

import { SolanaMints, TokenDictionary } from '@/shared/constants/tokens'
import type { Review } from '@/shared/types/review'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { TOKEN_PROGRAM_ID } from './constants'
import { fromBase64 } from './encoding'
import {
  acceptsJupiterReview,
  buildJupiterSwap,
  getJupiterSwapDetails,
} from './jupiterSwap'
import {
  accountInfo,
  createMockConnection,
  encodeTokenAccount,
  FIXED_BLOCKHASH,
} from './testFixtures'
import { findAssociatedTokenAddress } from './transfer'

const rpc = vi.hoisted(() => ({ connection: null as unknown }))
vi.mock('./rpc', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  getConnection: () => rpc.connection,
}))

const owner = TEST_ADDRESSES.solana
const wallet = new PublicKey(owner)
const authority = '5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1'
const programId = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4'
const ammKey = '58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2'
const ammProgram = '675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8'
const base = 'DQyrAcCrDXQ7NeoqGgDCZwBvWDcYmFCjSb9JtteuvPpz'
const quote = 'HLmqeL62xR1QoZ1HKKbXRrdN1p3phKpxRMb2VVopvBBz'
const sample = 'GkwFnmMDvn3HGMpJpWBg8tgJxr3NxNvg3AXxvXVPbRGJ'
const sol = 'GSFbPvFTbfcRNGs4EEZVF8tBjV6ChcTaBrTYGGsDAq8o'
const usdc = 'GWWjoZ2bZikAhhMAH5V3Mp6goHqnWAT6KqCZSHmqtoZ'
const token = TOKEN_PROGRAM_ID.toBase58()
const events = 'D8cy77BBepLMngZx6ZukaTff5hCt1HrWyKk3Hnd9oitf'
const { wSOL, USDC } = SolanaMints
const forward = {
  amount: '0.1',
  tokenIn: 'SOL',
  tokenOut: 'USDC',
  slippageBps: 50,
}
const reverse = {
  amount: '100',
  tokenIn: 'USDC',
  tokenOut: 'SOL',
  slippageBps: 50,
}

// Captured public route_v2 data from both directions. No secret keys or live RPC.
const fixture = (solIn = true) => {
  const [src, dst] = solIn ? ([sol, usdc] as const) : ([usdc, sol] as const)
  const leg = {
    inAmount: '100000000',
    outAmount: solIn ? '5695778' : '1746900371',
    inputMint: solIn ? wSOL : USDC,
    outputMint: solIn ? USDC : wSOL,
  }
  const accounts = [
    sample,
    src,
    dst,
    leg.inputMint,
    leg.outputMint,
    token,
    token,
    programId,
    events,
    programId,
    ammProgram,
    token,
    ammKey,
    authority,
    base,
    quote,
    src,
    dst,
    sample,
  ].map((pubkey, i) => ({
    pubkey,
    isSigner: i === 0,
    isWritable: [1, 2, 12, 14, 15, 16, 17].includes(i),
  }))
  const data = solIn
    ? 'u2T6zDHErxQA4fUFAAAAACLpVgAAAAAAMgAAAAAAAQAAAGkQJwAB'
    : 'u2T6zDHErxQA4fUFAAAAAJOVH2gAAAAAMgAAAAAAAQAAAGkQJwAB'
  return {
    ...leg,
    otherAmountThreshold: solIn ? '5667300' : '1738165870',
    swapMode: 'ExactIn',
    slippageBps: 50,
    routePlan: [
      {
        percent: 100,
        bps: 10000,
        swapInfo: { ...leg, ammKey, label: 'Raydium' },
      },
    ],
    swapInstruction: { programId, accounts, data },
    setupInstructions: [{ programId: 'untrusted', data: 'never forwarded' }],
    computeBudgetInstructions: [
      { programId: 'untrusted', data: 'never forwarded' },
    ],
  }
}

const setup = (solIn = true) => {
  const response = fixture(solIn)
  const fetcher = vi.fn(async () => Response.json(response))
  vi.stubGlobal('fetch', fetcher)
  const pool = Buffer.alloc(752)
  pool.writeBigUInt64LE(25n, 176)
  pool.writeBigUInt64LE(10_000n, 184)
  for (const [i, key] of [base, quote, wSOL, USDC].entries())
    pool.set(new PublicKey(key).toBytes(), 336 + i * 32)
  const input = 10_000_000_000_000n
  const net = 99_750_000n
  const output = (BigInt(response.outAmount) * (input + net)) / net
  const vault = (mint: string, amount: bigint, address = authority) =>
    accountInfo(0, encodeTokenAccount({ mint, amount, owner: address }))
  const stable = vault(USDC, 100000000n, owner)
  const fetchAccounts = vi
    .fn()
    .mockResolvedValue([
      accountInfo(0, pool, new PublicKey(ammProgram)),
      vault(wSOL, solIn ? input : output),
      vault(USDC, solIn ? output : input),
      solIn ? null : stable,
    ])
  rpc.connection = createMockConnection({
    getLatestBlockhash: vi
      .fn()
      .mockResolvedValue({ blockhash: FIXED_BLOCKHASH }),
    getMultipleAccountsInfo: fetchAccounts,
    getMinimumBalanceForRentExemption: vi.fn().mockResolvedValue(2039280),
  }).connection
  return { response, fetcher, pool, stable }
}

afterEach(() => vi.unstubAllGlobals())

describe('Jupiter pinned route', () => {
  it.each([true, false])(
    'builds exact-in locally, native input = %s',
    async (solIn) => {
      const { fetcher, response } = setup(solIn)
      const [request] = await buildJupiterSwap(solIn ? forward : reverse, owner)
      if (request?.kind !== 'solana.transaction')
        throw new Error('Missing swap')
      expect(fetcher).toHaveBeenCalledWith(
        expect.stringContaining('https://api.jup.ag/swap/v2/build?'),
        expect.objectContaining({ credentials: 'omit', redirect: 'error' })
      )
      expect(JSON.stringify(fetcher.mock.calls)).not.toContain(owner)
      const tx = VersionedTransaction.deserialize(
        fromBase64(request.transaction)
      )
      expect(tx.signatures).toEqual([new Uint8Array(64)])
      const message = TransactionMessage.decompile(tx.message)
      expect(message.payerKey.equals(wallet)).toBe(true)
      const keys = tx.message.staticAccountKeys.map((k) => k.toBase58())
      expect(keys).not.toContain(sample)
      expect(keys).not.toContain(
        findAssociatedTokenAddress(
          wallet,
          new PublicKey(wSOL),
          TOKEN_PROGRAM_ID
        ).toBase58()
      )
      const [budget, create, init] = message.instructions
      if (!create || !init || !budget) throw new Error('Missing instructions')
      const native = SystemInstruction.decodeCreateWithSeed(create)
      expect(native.lamports).toEqual(2039280 + (solIn ? 100000000 : 0))
      expect(native.basePubkey.equals(wallet)).toBe(true)
      expect(native.programId.equals(TOKEN_PROGRAM_ID)).toBe(true)
      expect(init.data[0]).toBe(18)
      expect(message.instructions).toHaveLength(solIn ? 6 : 5)
      const swap = message.instructions.at(-2)
      expect(swap?.programId.toBase58()).toBe(programId)
      expect(swap?.data.toString('base64')).toBe(response.swapInstruction.data)
      expect(
        swap?.keys[solIn ? 1 : 2]?.pubkey.equals(native.newAccountPubkey)
      ).toBe(true)
      expect(
        swap?.keys[solIn ? 2 : 1]?.pubkey.equals(
          findAssociatedTokenAddress(
            wallet,
            new PublicKey(USDC),
            TOKEN_PROGRAM_ID
          )
        )
      ).toBe(true)
      const close = message.instructions.at(-1)
      expect(close?.keys[0]?.pubkey.equals(native.newAccountPubkey)).toBe(true)
      expect(close?.keys[1]?.pubkey.equals(wallet)).toBe(true)
      expect(close?.data[0]).toBe(9)
      expect(getJupiterSwapDetails(request)).toMatchObject({
        expected: solIn ? '5.695778 USDC' : '1.746900371 SOL',
        minimum: solIn ? '5.667299 USDC' : '1.738165869 SOL',
        slippageBps: 50,
      })
      const review: Pick<Review, 'status' | 'warnings' | 'effects' | 'fee'> = {
        status: 'ok',
        warnings: [],
        fee: { ...TokenDictionary.solana.SOL, raw: 5000n },
        effects: [
          {
            type: 'balance',
            token: TokenDictionary.solana.SOL,
            delta: solIn ? -102039280n : 1746900371n,
          },
          {
            type: 'balance',
            token: TokenDictionary.solana.USDC,
            delta: solIn ? 5695778n : -100000000n,
          },
        ],
      }
      expect(acceptsJupiterReview(request, review)).toBe(true)
      expect(acceptsJupiterReview({ ...request }, review)).toBe(false)
      expect(
        acceptsJupiterReview(request, { ...review, status: 'undetermined' })
      ).toBe(false)
      expect(
        acceptsJupiterReview(request, {
          ...review,
          warnings: ['unknownProgram'],
        })
      ).toBe(false)
      expect(acceptsJupiterReview(request, { ...review, fee: null })).toBe(
        false
      )
      expect(
        acceptsJupiterReview(request, {
          ...review,
          fee: { ...TokenDictionary.solana.SOL, raw: 10001n },
        })
      ).toBe(false)
      const spend = review.effects[solIn ? 0 : 1]
      if (spend?.type !== 'balance') throw new Error('Missing debit')
      spend.delta--
      expect(acceptsJupiterReview(request, review)).toBe(false)
      spend.delta++
      request.transaction = 'changed'
      expect(acceptsJupiterReview(request, review)).toBe(false)
    }
  )

  it.each([
    { inputMint: USDC },
    { otherAmountThreshold: '1' },
    { swapMode: 'ExactOut' },
    { slippageBps: 100 },
    { inAmount: '1' },
    { outAmount: '1' },
    { platformFee: { feeBps: 1 } },
    { tipInstruction: {} },
    { otherInstructions: [{}] },
    { cleanupInstruction: {} },
    { routePlan: [] },
  ])('refuses quote mismatch %o', async (edits) => {
    Object.assign(setup().response, edits)
    await expect(buildJupiterSwap(forward, owner)).rejects.toThrow()
  })

  it('refuses altered route data', async () => {
    setup().response.swapInstruction.data = 'AAAA'
    await expect(buildJupiterSwap(forward, owner)).rejects.toThrow(
      'quote does not match'
    )
  })

  it('rejects oversized, malformed and rate-limited responses', async () => {
    const { fetcher } = setup()
    fetcher.mockResolvedValueOnce(new Response('x'.repeat(65_537)))
    await expect(buildJupiterSwap(forward, owner)).rejects.toThrow('Oversized')
    fetcher.mockResolvedValueOnce(new Response('<html>'))
    await expect(buildJupiterSwap(forward, owner)).rejects.toThrow('Malformed')
    fetcher.mockResolvedValueOnce(new Response(null, { status: 429 }))
    await expect(buildJupiterSwap(forward, owner)).rejects.toThrow(
      'unavailable'
    )
    expect(fetcher).toHaveBeenCalledTimes(3)
  })

  it.each([0, 1, 2, 3, 5, 7, 9, 10, 12, 13, 14, 15, 18])(
    'rejects substitutions at key %s',
    async (index) => {
      const account = setup().response.swapInstruction.accounts[index]
      if (!account) throw new Error('Missing account')
      account.pubkey = owner
      await expect(buildJupiterSwap(forward, owner)).rejects.toThrow(
        'quote does not match'
      )
    }
  )

  it('rejects a stale quote against live reserves', async () => {
    setup().pool.writeBigUInt64LE(500_000_000_000n, 192)
    await expect(buildJupiterSwap(forward, owner)).rejects.toThrow('stale')
  })

  it('rejects a pre-existing USDC delegate', async () => {
    setup(false).stable.data[72] = 1
    await expect(buildJupiterSwap(reverse, owner)).rejects.toThrow('authority')
  })

  it('rejects an added signer and altered mint order', async () => {
    const { response, pool } = setup()
    const account = response.swapInstruction.accounts[14]
    if (!account) throw new Error('Missing vault')
    account.isSigner = true
    await expect(buildJupiterSwap(forward, owner)).rejects.toThrow(
      'quote does not match'
    )
    account.isSigner = false
    pool.set(new PublicKey(USDC).toBytes(), 400)
    await expect(buildJupiterSwap(forward, owner)).rejects.toThrow(
      'Unexpected Raydium pool'
    )
  })

  // Explicit opt-in. Query Jupiter and the three public Raydium accounts only.
  // The balance is synthetic. No wallet address, simulation or signature leaves the process.
  if (process.env.WAILLET_LIVE_JUPITER === '1') {
    it.each([forward, reverse])(
      'builds unsigned $tokenIn via the live anonymous route',
      async (intent) => {
        const read = new Connection(
          'https://api.mainnet-beta.solana.com',
          'confirmed'
        )
        const fetchAccounts = read.getMultipleAccountsInfo.bind(read)
        vi.spyOn(read, 'getMultipleAccountsInfo').mockImplementation(
          async (keys) => {
            expect(keys.slice(0, 3).map((key) => key.toBase58())).toEqual([
              ammKey,
              base,
              quote,
            ])
            const pools = await fetchAccounts(keys.slice(0, 3))
            const stable = encodeTokenAccount({
              mint: USDC,
              amount: 100000000n,
              owner,
            })
            return [...pools, { ...accountInfo(0), data: Buffer.from(stable) }]
          }
        )
        rpc.connection = read
        const [request] = await buildJupiterSwap(intent, owner)
        if (request?.kind !== 'solana.transaction')
          throw new Error('Missing swap')
        expect(getJupiterSwapDetails(request)?.minimum).toContain(
          intent.tokenOut
        )
        expect(
          VersionedTransaction.deserialize(fromBase64(request.transaction))
            .signatures
        ).toEqual([new Uint8Array(64)])
      },
      14000
    )
  }

  it.each([
    { amount: '0' },
    { amount: '-1' },
    { tokenIn: 'ETH' },
    { tokenOut: 'SOL' },
    { slippageBps: 101 },
  ])('refuses invalid intent %o before fetching', async (edits) => {
    const { fetcher } = setup()
    await expect(
      buildJupiterSwap({ ...forward, ...edits }, owner)
    ).rejects.toThrow()
    expect(fetcher).not.toHaveBeenCalled()
  })
})
