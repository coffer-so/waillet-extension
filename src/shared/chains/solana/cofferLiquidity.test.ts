import type * as Sdk from '@coffer_so/sdk'
import {
  PublicKey,
  SystemInstruction,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'

import { SolanaMints } from '@/shared/constants/tokens'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { buildCofferLiquidity, getLiquidityDetails } from './cofferLiquidity'
import {
  COFFER_POOL_PROGRAM_ID,
  COFFER_SINGLE_TOKEN_PROGRAM_ID,
  SYSTEM_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
} from './constants'
import { fromBase64 } from './encoding'
import {
  createMockConnection,
  FIXED_BLOCKHASH,
  fixtureAddress,
} from './testFixtures'

const state = vi.hoisted(() => ({
  rpc: null as unknown,
  sync: vi.fn(),
  quoteRemove: vi.fn(),
  buildRemoveLiquidityTx: vi.fn(),
  zap: {
    quote: vi.fn(),
    resolveExtraAccounts: vi.fn(),
    ensureUserTokenAccountIxs: vi.fn(),
    buildTx: vi.fn(),
  },
}))

vi.mock('./rpc', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  getConnection: () => state.rpc,
}))

vi.mock('@coffer_so/sdk', async (original) => ({
  ...(await original<typeof Sdk>()),
  CofferPoolClient: class {
    sync = state.sync
    quoteRemove = state.quoteRemove
    buildRemoveLiquidityTx = state.buildRemoveLiquidityTx
    plannedZap = state.zap
  },
  decodePoolAccount: () => ({
    hookProgram: PublicKey.default,
    layoutVersion: 1,
  }),
  validatePlannedZapLpMint: () => ({ decimals: 9, isInitialized: true }),
}))

class Amount {
  constructor(readonly raw: string) {}
  toString() {
    return this.raw
  }
}

const owner = TEST_ADDRESSES.solana
const user = new PublicKey(owner)
const pool = new PublicKey(fixtureAddress(38))
const lpMint = new PublicKey(fixtureAddress(39))
const mints = [new PublicKey(SolanaMints.wSOL), new PublicKey(SolanaMints.USDC)]
const snapshot = {
  address: pool,
  poolEnabled: true,
  swapsEnabled: true,
  layoutVersion: 1,
  lpMint,
  lpTokenProgram: TOKEN_PROGRAM_ID,
  lpTotalSupply: new Amount('1000000000'),
  tokenCount: 2,
  lookupTable: PublicKey.default,
  tokens: mints.map((mint, index) => ({
    mint,
    index,
    decimals: index ? 6 : 9,
    tokenProgram: TOKEN_PROGRAM_ID,
  })),
}
const quote = {
  layout: { mints, lpMint, pool, cofferPoolProgram: COFFER_POOL_PROGRAM_ID },
  snapshots: { pool: { data: [] } },
  tokenInIndex: 0,
  amountIn: 100000000n,
  plan: { validUntilSlot: 120n },
  estimatedLp: 1000000000n,
  minimumLp: 995000000n,
}
const wireData = (withdraw: boolean) => {
  const data = Buffer.alloc(withdraw ? 36 : 93)
  data.write(withdraw ? '5055d14818ceb16c' : 'fc0a53ee02ee4b1a', 'hex')
  data.writeBigUInt64LE(100000000n, 8)
  if (withdraw) {
    data.writeUInt32LE(2, 16)
    data.writeBigUInt64LE(995n, 20)
    data.writeBigUInt64LE(1n, 28)
  } else {
    data.writeBigUInt64LE(995000000n, 17)
    data.writeUInt32LE(2, 25)
    data.writeBigUInt64LE(120n, 85)
  }
  return data
}
const sdkBuild = (programId: PublicKey, signer = user) => ({
  ok: true,
  data: {
    instructions: [
      new TransactionInstruction({
        programId,
        data: wireData(programId.equals(COFFER_POOL_PROGRAM_ID)),
        keys: [pool, lpMint, new PublicKey(fixtureAddress(40)), signer].map(
          (pubkey, i) => ({
            pubkey,
            isSigner: i === 3,
            isWritable: true,
          })
        ),
      }),
    ],
  },
})
const deposit = {
  operation: 'deposit',
  pool: pool.toBase58(),
  amount: '0.1',
  asset: 'SOL',
} as const
const withdraw = { ...deposit, operation: 'withdraw', asset: 'LP' } as const

beforeEach(() => {
  vi.clearAllMocks()
  state.rpc = createMockConnection({
    getLatestBlockhash: vi
      .fn()
      .mockResolvedValue({ blockhash: FIXED_BLOCKHASH }),
    getAccountInfo: vi
      .fn()
      .mockResolvedValue({ owner: TOKEN_PROGRAM_ID, data: Buffer.alloc(82) }),
  }).connection
  state.sync.mockResolvedValue({ ok: true, data: snapshot })
  state.zap.quote.mockResolvedValue({ ok: true, data: quote })
  state.zap.resolveExtraAccounts.mockResolvedValue({ ok: true, data: {} })
  state.zap.ensureUserTokenAccountIxs.mockImplementation(() => [])
  state.zap.buildTx.mockImplementation(() =>
    sdkBuild(COFFER_SINGLE_TOKEN_PROGRAM_ID)
  )
  state.quoteRemove.mockReturnValue({
    ok: true,
    data: { receivedAmounts: [new Amount('1000'), new Amount('1')] },
  })
  state.buildRemoveLiquidityTx.mockImplementation(() =>
    sdkBuild(COFFER_POOL_PROGRAM_ID)
  )
})

it('binds the single-asset budget, pool and floor to one unsigned transaction', async () => {
  const [request] = await buildCofferLiquidity(deposit, owner)
  if (request?.kind !== 'solana.transaction')
    throw new Error('Missing transaction')
  expect(state.zap.quote).toHaveBeenCalledWith(0, 100000000n, {
    slippageHundredthsBps: 5000,
    validForSlots: 120,
  })
  const tx = VersionedTransaction.deserialize(fromBase64(request.transaction))
  const decoded = TransactionMessage.decompile(tx.message)
  expect(decoded.payerKey.equals(user)).toBe(true)
  expect(tx.signatures.every((s) => s.every((byte) => byte === 0))).toBe(true)
  expect(decoded.instructions).toHaveLength(3)
  expect(
    SystemInstruction.decodeTransfer(decoded.instructions[0]!).lamports
  ).toBe(100000000n)
  expect(getLiquidityDetails({ ...request })?.at(-1)?.value).toBe('0.995')
  expect(
    getLiquidityDetails({ ...request, transaction: 'different' })
  ).toBeUndefined()
})

it('never wraps wallet SOL for a WSOL deposit', async () => {
  const [request] = await buildCofferLiquidity(
    { ...deposit, asset: 'WSOL' },
    owner
  )
  if (request?.kind !== 'solana.transaction')
    throw new Error('Missing transaction')
  const tx = VersionedTransaction.deserialize(fromBase64(request.transaction))
  expect(tx.message.compiledInstructions).toHaveLength(1)
})

it('withdraws LP with positive per-leg net minimums even for dust', async () => {
  const [request] = await buildCofferLiquidity(withdraw, owner)
  expect(state.buildRemoveLiquidityTx).toHaveBeenCalledWith({
    user,
    autoMigrate: false,
    lpAmount: new Amount('100000000'),
    minimumTokenAmounts: [new Amount('995'), new Amount('1')],
  })
  expect(getLiquidityDetails(request!)?.at(-1)?.value).toBe('0.000001 USDC')
})

it.each([
  { ...deposit, amount: '0' },
  { ...deposit, amount: '18446744074' },
  { ...deposit, amount: '1.0000000001' },
  { ...deposit, asset: 'FAKE' },
  { ...withdraw, asset: 'SOL' },
  { ...withdraw, pool: fixtureAddress(4) },
])('rejects invalid requests %o', async (intent) => {
  await expect(buildCofferLiquidity(intent, owner)).rejects.toThrow()
})

it('rejects hooks, redirected signer, wrong program, missing floor and empty withdrawal', async () => {
  state.sync.mockResolvedValueOnce({
    ok: true,
    data: { ...snapshot, hook: { active: true } },
  })
  await expect(buildCofferLiquidity(deposit, owner)).rejects.toThrow(
    'Unsupported'
  )
  state.zap.buildTx.mockReturnValueOnce(
    sdkBuild(COFFER_SINGLE_TOKEN_PROGRAM_ID, lpMint)
  )
  await expect(buildCofferLiquidity(deposit, owner)).rejects.toThrow(
    'Unexpected'
  )
  state.zap.buildTx.mockReturnValueOnce(sdkBuild(SYSTEM_PROGRAM_ID))
  await expect(buildCofferLiquidity(deposit, owner)).rejects.toThrow(
    'Unexpected'
  )
  state.zap.quote.mockResolvedValueOnce({
    ok: true,
    data: { ...quote, minimumLp: 0n },
  })
  await expect(buildCofferLiquidity(deposit, owner)).rejects.toThrow('mismatch')
  state.quoteRemove.mockReturnValueOnce({
    ok: true,
    data: { receivedAmounts: [new Amount('0'), new Amount('0')] },
  })
  await expect(buildCofferLiquidity(withdraw, owner)).rejects.toThrow('pays no')
})

it('rejects a different spend or minimum encoded in the built instruction', async () => {
  const zap = sdkBuild(COFFER_SINGLE_TOKEN_PROGRAM_ID)
  zap.data.instructions[0]!.data.writeBigUInt64LE(200000000n, 8)
  state.zap.buildTx.mockReturnValueOnce(zap)
  await expect(buildCofferLiquidity(deposit, owner)).rejects.toThrow(
    'did not match'
  )
  const exit = sdkBuild(COFFER_POOL_PROGRAM_ID)
  exit.data.instructions[0]!.data.writeBigUInt64LE(0n, 20)
  state.buildRemoveLiquidityTx.mockReturnValueOnce(exit)
  await expect(buildCofferLiquidity(withdraw, owner)).rejects.toThrow(
    'did not match'
  )
})
