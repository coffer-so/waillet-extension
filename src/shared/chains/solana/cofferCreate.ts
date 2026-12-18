import './bufferGlobal'

import {
  buildAtomicDeploy,
  DEFAULT_INITIAL_LP_SUPPLY,
  getConfig,
  LP_DECIMALS,
  LP_MINT_SEED,
  MAINNET_V51_FACTORY_PROGRAMS,
  minVirtualBalance,
  POOL_SEED,
  randomPoolId,
} from '@coffer_so/sdk'
import type { LpMetadataArgs } from '@coffer_so/sdk'
import {
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'

import { ChainDictionary } from '@/shared/config/chains'
import { SolanaMints } from '@/shared/constants/tokens'
import type { SignRequest } from '@/shared/types/review'
import { formatRawAmount, parseDecimalAmount } from '@/shared/utils/amount'

import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  COFFER_POOL_PROGRAM_ID,
  COMPUTE_BUDGET_PROGRAM_ID,
  SYSTEM_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  TokenLayout,
} from './constants'
import { toBase64 } from './encoding'
import { assertMainnet, getConnection } from './rpc'
import { findAssociatedTokenAddress } from './transfer'

// Everything below is pinned. The intent carries only two decimal amounts;
// no mint, program, fee, hook, metadata or instruction comes from outside.

/** v5.1 factory `CofferPoolConfig` (owner 8iQt…, protocol admin = Treasury PDA). */
export const COFFER_CREATE_CONFIG = new PublicKey(
  '23JSwmz7c1JhYACmBQJ4nQvWMpQ4ScLjhNznv7U9dJpx'
)
export const COFFER_CREATE_TREASURY = new PublicKey(
  'B4gyhrqLzX36VEu54ShqgTkb4TpXooTdxtcmvER3d3Bg'
)
const SOL_MINT = new PublicKey(SolanaMints.wSOL)
const USDC_MINT = new PublicKey(SolanaMints.USDC)
const MINTS = [SOL_MINT, USDC_MINT] as const
const DECIMALS = [9, 6] as const
export const COFFER_CREATE_WEIGHTS_BPS = [5_000, 5_000] as const
/** Hundredths of a bp: 3_000 = 0.30 %. */
export const COFFER_CREATE_SWAP_FEE_RATE = 3_000
export const COFFER_CREATE_LP_METADATA: LpMetadataArgs = Object.freeze({
  name: 'Coffer SOL-USDC 50/50',
  symbol: 'cLP',
  uri: 'https://waillet-be.coffer.so/v1/metadata/coffer-sol-usdc.json',
})
const INITIAL_LP = BigInt(DEFAULT_INITIAL_LP_SUPPLY.toString())
/** Initial price band (USDC per SOL) that guards against typos. */
export const COFFER_CREATE_PRICE_MIN = 1n
export const COFFER_CREATE_PRICE_MAX = 100_000n
/** Rent for pool, LP mint, 3 ATAs + wSOL ATA, plus fees (~0.035 SOL used). */
export const COFFER_CREATE_SOL_RESERVE = 50_000_000n
const MAX_SOL = 100_000n * 10n ** 9n
const MAX_USDC = 100_000_000n * 10n ** 6n
const INIT_DISCRIMINATOR = '5fb40aac54aee828'
const SEED_DISCRIMINATOR = 'b4395e2349300d0b'

type Intent = { sol: string; usdc: string }
// bn.js is not a direct dependency; reuse the SDK's own BN class.
type Big = ReturnType<typeof randomPoolId>
const big = (v: bigint): Big =>
  new (randomPoolId().constructor as new (s: string) => Big)(v.toString())
type Row = { label: string; value: string }
type LocalRequest = Extract<SignRequest, { kind: 'solana.transaction' }> & {
  [details]?: { transaction: string; rows: Row[]; lpMint?: string }
}
const details = Symbol('localCofferCreate')

export const getCreatedLpMint = (request: SignRequest) => {
  if (request.kind !== 'solana.transaction') return
  const summary = (request as LocalRequest)[details]
  if (summary?.transaction === request.transaction) return summary.lpMint
}

export const getCofferCreateDetails = (
  request: SignRequest
): Row[] | undefined => {
  if (request.kind !== 'solana.transaction') return
  const summary = (request as LocalRequest)[details]
  if (summary?.transaction === request.transaction) return summary.rows
}

const fail = (reason: string): never => {
  throw new Error(`Coffer pool creation: ${reason}`)
}

const u16 = (v: number) => {
  const b = Buffer.alloc(2)
  b.writeUInt16LE(v)
  return b
}
const u32 = (v: number) => {
  const b = Buffer.alloc(4)
  b.writeUInt32LE(v)
  return b
}
const u64 = (v: bigint) => {
  const b = Buffer.alloc(8)
  b.writeBigUInt64LE(v)
  return b
}
const vecU64 = (values: readonly bigint[]) =>
  Buffer.concat([u32(values.length), ...values.map(u64)])
const str = (v: string) => {
  const bytes = Buffer.from(v, 'utf8')
  return Buffer.concat([u32(bytes.length), bytes])
}

/** Exact Borsh `initialize_pool` data the pinned intent must produce. */
export const expectedInitData = (virtual: bigint[], poolId: bigint) =>
  Buffer.concat([
    Buffer.from(INIT_DISCRIMINATOR, 'hex'),
    vecU64(COFFER_CREATE_WEIGHTS_BPS.map(BigInt)),
    vecU64(virtual),
    u32(COFFER_CREATE_SWAP_FEE_RATE),
    u64(poolId),
    str(COFFER_CREATE_LP_METADATA.name),
    str(COFFER_CREATE_LP_METADATA.symbol),
    str(COFFER_CREATE_LP_METADATA.uri),
    u16(0), // creator fee
    u16(0), // deposit fee
    u16(0), // withdraw fee
    Buffer.from([0]), // no hook
    u16(0), // LP transfer fee
  ])

export const expectedSeedData = (amounts: bigint[]) =>
  Buffer.concat([
    Buffer.from(SEED_DISCRIMINATOR, 'hex'),
    vecU64(amounts),
    u64(INITIAL_LP),
  ])

const parse = (text: unknown, decimals: number, max: bigint, asset: string) => {
  if (typeof text !== 'string' || text.length > 32)
    fail(`invalid ${asset} amount`)
  let raw: bigint
  try {
    raw = parseDecimalAmount(text as string, decimals)
  } catch {
    return fail(`invalid ${asset} amount`)
  }
  // The v6.1 virtual-balance floor is one whole token per side (6105).
  if (raw < 10n ** BigInt(decimals)) fail(`minimum is 1 ${asset}`)
  if (raw > max) fail(`${asset} amount too large`)
  return raw
}

/** Validates the two amounts and derives everything else from pinned values. */
export const planCofferCreate = (intent: Intent) => {
  if (!intent || typeof intent !== 'object') fail('invalid request')
  const keys = Object.keys(intent).sort().join(',')
  if (keys !== 'sol,usdc') fail('only sol and usdc amounts are accepted')
  const sol = parse(intent.sol, DECIMALS[0], MAX_SOL, 'SOL')
  const usdc = parse(intent.usdc, DECIMALS[1], MAX_USDC, 'USDC')
  // price (USDC/SOL) = (usdc / 1e6) / (sol / 1e9) = usdc * 1000 / sol
  if (
    usdc * 1000n < COFFER_CREATE_PRICE_MIN * sol ||
    usdc * 1000n > COFFER_CREATE_PRICE_MAX * sol
  )
    fail(
      `initial price must be ${COFFER_CREATE_PRICE_MIN}–${COFFER_CREATE_PRICE_MAX} USDC per SOL`
    )
  const seed = [sol, usdc]
  // CF = 1x: virtual = actual + 1 raw (6104 needs V > A). The 50/50 price
  // is the ratio of the user's own deposits.
  const virtual = seed.map((a) => a + 1n)
  virtual.forEach((v, i) => {
    if (v < minVirtualBalance(DECIMALS[i] ?? 0)) fail('virtual balance floor')
  })
  const priceMicro = (usdc * 10n ** 9n) / sol // USDC raw (6 dp) per 1 SOL
  return { sol, usdc, seed, virtual, price: formatRawAmount(priceMicro, 6) }
}

const createAtaIdempotent = (
  payer: PublicKey,
  ata: PublicKey,
  owner: PublicKey,
  mint: PublicKey
) =>
  new TransactionInstruction({
    programId: ASSOCIATED_TOKEN_PROGRAM_ID,
    keys: [
      { pubkey: payer, isSigner: true, isWritable: true },
      { pubkey: ata, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: false, isWritable: false },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: Buffer.from([1]),
  })

/** Wraps exactly `lamports` into the owner's wSOL ATA. Never closes it. */
export const buildWrapInstructions = (user: PublicKey, lamports: bigint) => {
  const ata = findAssociatedTokenAddress(user, SOL_MINT, TOKEN_PROGRAM_ID)
  return [
    createAtaIdempotent(user, ata, user, SOL_MINT),
    SystemProgram.transfer({ fromPubkey: user, toPubkey: ata, lamports }),
    new TransactionInstruction({
      programId: TOKEN_PROGRAM_ID,
      keys: [{ pubkey: ata, isSigner: false, isWritable: true }],
      data: Buffer.from([17]),
    }),
  ]
}

const tokenAmount = (data: Uint8Array | undefined, owner: PublicKey) => {
  if (!data || data.length < TokenLayout.accountSize) return 0n
  const buf = Buffer.from(data)
  if (
    !USDC_MINT.equals(new PublicKey(buf.subarray(0, 32))) ||
    !owner.equals(new PublicKey(buf.subarray(32, 64))) ||
    buf[TokenLayout.state] !== 1
  )
    return 0n
  return buf.readBigUInt64LE(TokenLayout.amount)
}

const at = (keys: PublicKey[], i: number) => keys[i] ?? PublicKey.default

type Decoded = { programId: PublicKey; keys: PublicKey[]; data: Buffer }

/** Every deploy instruction must be one of the pinned shapes, in order. */
const verifyDeploy = (
  txs: VersionedTransaction[],
  user: PublicKey,
  pool: PublicKey,
  lpMint: PublicKey,
  init: Buffer,
  seed: Buffer
) => {
  const userLp = findAssociatedTokenAddress(user, lpMint, TOKEN_2022_PROGRAM_ID)
  const solVault = findAssociatedTokenAddress(pool, SOL_MINT, TOKEN_PROGRAM_ID)
  const usdcVault = findAssociatedTokenAddress(
    pool,
    USDC_MINT,
    TOKEN_PROGRAM_ID
  )
  const allowedAtas = new Map<string, [PublicKey, PublicKey, PublicKey]>([
    [solVault.toBase58(), [pool, SOL_MINT, TOKEN_PROGRAM_ID]],
    [usdcVault.toBase58(), [pool, USDC_MINT, TOKEN_PROGRAM_ID]],
    [userLp.toBase58(), [user, lpMint, TOKEN_2022_PROGRAM_ID]],
  ])
  const seen = { init: 0, seed: 0, atas: new Set<string>() }
  for (const [t, tx] of txs.entries()) {
    const msg = tx.message
    if (
      tx.version !== 0 ||
      msg.addressTableLookups.length !== 0 ||
      msg.header.numRequiredSignatures !== 1 ||
      !at(msg.staticAccountKeys, 0).equals(user) ||
      tx.serialize().length > 1232
    )
      fail('unexpected transaction shape')
    const ixs: Decoded[] = msg.compiledInstructions.map((ix) => ({
      programId: at(msg.staticAccountKeys, ix.programIdIndex),
      keys: ix.accountKeyIndexes.map((i) => at(msg.staticAccountKeys, i)),
      data: Buffer.from(ix.data),
    }))
    const signerOk = (k: PublicKey) =>
      msg.staticAccountKeys.findIndex((x) => x.equals(k)) === 0
    for (const ix of ixs) {
      const p = ix.programId
      if (p.equals(COMPUTE_BUDGET_PROGRAM_ID)) {
        if (
          ix.keys.length ||
          ix.data.length !== 5 ||
          ix.data[0] !== 2 ||
          ix.data.readUInt32LE(1) > 1_400_000
        )
          fail('unexpected compute budget instruction')
      } else if (p.equals(ASSOCIATED_TOKEN_PROGRAM_ID)) {
        const want = allowedAtas.get(at(ix.keys, 1).toBase58())
        if (
          !want ||
          ix.data.length !== 1 ||
          ix.data[0] !== 1 ||
          ix.keys.length !== 6 ||
          !at(ix.keys, 0).equals(user) ||
          !at(ix.keys, 2).equals(want[0]) ||
          !at(ix.keys, 3).equals(want[1]) ||
          !at(ix.keys, 4).equals(SYSTEM_PROGRAM_ID) ||
          !at(ix.keys, 5).equals(want[2]) ||
          seen.atas.has(at(ix.keys, 1).toBase58())
        )
          fail('unexpected token account instruction')
        seen.atas.add(at(ix.keys, 1).toBase58())
      } else if (p.equals(COFFER_POOL_PROGRAM_ID)) {
        const isInit = ix.data.equals(init)
        const isSeed = ix.data.equals(seed)
        if (isInit) {
          if (
            seen.init ||
            seen.seed ||
            !at(ix.keys, 0).equals(COFFER_CREATE_CONFIG) ||
            !at(ix.keys, 1).equals(pool) ||
            !at(ix.keys, 2).equals(lpMint) ||
            !at(ix.keys, 3).equals(user) ||
            !signerOk(user) ||
            !at(ix.keys, 4).equals(TOKEN_2022_PROGRAM_ID) ||
            !at(ix.keys, 5).equals(ASSOCIATED_TOKEN_PROGRAM_ID) ||
            !at(ix.keys, 6).equals(SYSTEM_PROGRAM_ID) ||
            ix.keys.length !== 9 ||
            !at(ix.keys, 7).equals(SOL_MINT) ||
            !at(ix.keys, 8).equals(USDC_MINT)
          )
            fail('initialize_pool mismatch')
          seen.init++
        } else if (isSeed) {
          // [pool, lp_mint, user_lp, user, lp_token_program] +
          // [user_account, vault] x n + mints + token programs.
          const tail = [
            findAssociatedTokenAddress(user, SOL_MINT, TOKEN_PROGRAM_ID),
            solVault,
            findAssociatedTokenAddress(user, USDC_MINT, TOKEN_PROGRAM_ID),
            usdcVault,
            ...MINTS,
            TOKEN_PROGRAM_ID,
            TOKEN_PROGRAM_ID,
          ]
          if (
            !seen.init ||
            seen.seed ||
            t !== txs.length - 1 ||
            !at(ix.keys, 0).equals(pool) ||
            !at(ix.keys, 1).equals(lpMint) ||
            !at(ix.keys, 2).equals(userLp) ||
            !at(ix.keys, 3).equals(user) ||
            !at(ix.keys, 4).equals(TOKEN_2022_PROGRAM_ID) ||
            ix.keys.length !== 5 + tail.length ||
            tail.some((k, i) => !at(ix.keys, 5 + i).equals(k))
          )
            fail('seed_liquidity mismatch')
          seen.seed++
        } else fail('unexpected Coffer instruction')
      } else fail(`unexpected program ${p.toBase58()}`)
    }
  }
  if (seen.init !== 1 || seen.seed !== 1 || seen.atas.size !== 3)
    fail('incomplete deploy')
}

const request = (
  tx: VersionedTransaction,
  rows: Row[],
  lpMint?: string
): LocalRequest => {
  const transaction = toBase64(tx.serialize())
  return {
    kind: 'solana.transaction',
    source: { type: 'agent', chatSession: '' },
    transaction,
    submit: true,
    [details]: Object.freeze({ transaction, rows, lpMint }),
  }
}

/**
 * Builds a new 50/50 SOL/USDC Coffer pool on the pinned v5.1 factory, seeded
 * with the owner's own SOL and USDC. Returns [wrap SOL, ...deploy] — the
 * wallet signs and confirms them in order. The owner becomes pool admin.
 */
export const buildCofferCreate = async (
  intent: Intent,
  owner: string
): Promise<SignRequest[]> => {
  let user: PublicKey
  try {
    user = new PublicKey(owner)
  } catch {
    return fail('invalid owner')
  }
  if (user.toBase58() !== owner || !PublicKey.isOnCurve(user.toBytes()))
    fail('invalid owner')
  const plan = planCofferCreate(intent)

  const connection = getConnection()
  await assertMainnet(connection)
  const usdcAta = findAssociatedTokenAddress(user, USDC_MINT, TOKEN_PROGRAM_ID)
  const [wallet, usdcAccount, config] =
    await connection.getMultipleAccountsInfo(
      [user, usdcAta, COFFER_CREATE_CONFIG],
      'confirmed'
    )
  if (!wallet || BigInt(wallet.lamports) < plan.sol + COFFER_CREATE_SOL_RESERVE)
    fail(
      `need ${formatRawAmount(plan.sol + COFFER_CREATE_SOL_RESERVE, 9)} SOL incl. rent`
    )
  if (tokenAmount(usdcAccount?.data, user) < plan.usdc)
    fail('insufficient USDC')
  if (
    !config ||
    !config.owner.equals(COFFER_POOL_PROGRAM_ID) ||
    config.data.length !== 202 ||
    !COFFER_CREATE_TREASURY.equals(
      new PublicKey(Buffer.from(config.data).subarray(8, 40))
    )
  )
    fail('pinned pool config mismatch')

  const cfg = getConfig('mainnet', {
    programs: MAINNET_V51_FACTORY_PROGRAMS,
    rpcEndpoints: [ChainDictionary.solana.rpcUrl],
  })
  if (!cfg.programs.cofferPool.equals(COFFER_POOL_PROGRAM_ID))
    fail('factory program mismatch')
  const { blockhash } = await connection.getLatestBlockhash('confirmed')
  const built = await buildAtomicDeploy(cfg, connection, {
    payer: user,
    config: COFFER_CREATE_CONFIG,
    mints: [...MINTS],
    tokenPrograms: [TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID],
    tokenDecimals: [...DECIMALS],
    weights: COFFER_CREATE_WEIGHTS_BPS.map((w) => big(BigInt(w))),
    virtualBalances: plan.virtual.map((v) => big(v)),
    seedAmounts: plan.seed.map((v) => big(v)),
    swapFeeRate: COFFER_CREATE_SWAP_FEE_RATE,
    initialLpSupply: big(INITIAL_LP),
    lpMetadata: { ...COFFER_CREATE_LP_METADATA },
    creatorFeeBps: 0,
    depositFeeBps: 0,
    withdrawFeeBps: 0,
    lpTransferFeeBps: 0,
    hookConfig: null,
    lpTokenProgram: TOKEN_2022_PROGRAM_ID,
    swapsEnabledAtLaunch: true,
    layout: 'auto',
    allowSplit: false,
    blockhash,
  })

  const id = built.expectedIdentity
  const poolId = id.poolId
  const [pool] = PublicKey.findProgramAddressSync(
    [Buffer.from(POOL_SEED), COFFER_CREATE_CONFIG.toBuffer(), u64(poolId)],
    COFFER_POOL_PROGRAM_ID
  )
  const [lpMint] = PublicKey.findProgramAddressSync(
    [Buffer.from(LP_MINT_SEED), pool.toBuffer()],
    COFFER_POOL_PROGRAM_ID
  )
  if (
    !built.poolPda.equals(pool) ||
    !built.lpMint.equals(lpMint) ||
    !['single', 'split'].includes(built.layout) ||
    built.altAddress !== null ||
    built.transactions.length !== (built.layout === 'single' ? 1 : 2) ||
    !id.programId.equals(COFFER_POOL_PROGRAM_ID) ||
    !id.config.equals(COFFER_CREATE_CONFIG) ||
    !id.poolAdmin.equals(user) ||
    id.swapFeeRate !== COFFER_CREATE_SWAP_FEE_RATE ||
    id.swapsEnabled !== true ||
    id.mints.length !== 2 ||
    id.mints.some((m, i) => !m.equals(at([...MINTS], i))) ||
    id.weights.some(
      (w, i) => w !== BigInt(COFFER_CREATE_WEIGHTS_BPS[i] ?? 0)
    ) ||
    built.seedSnapshot.token2022Accounts.length !== 0 ||
    built.seedSnapshot.netAmounts.some((a, i) => a !== plan.seed[i])
  )
    fail('SDK deploy does not match the pinned intent')
  verifyDeploy(
    built.transactions,
    user,
    pool,
    lpMint,
    expectedInitData(plan.virtual, poolId),
    expectedSeedData(plan.seed)
  )

  const rows: Row[] = [
    { label: 'Action', value: 'Create Coffer pool' },
    { label: 'Pair', value: 'SOL / USDC, 50 / 50' },
    { label: 'Deposit', value: `${formatRawAmount(plan.sol, 9)} SOL` },
    { label: 'Deposit', value: `${formatRawAmount(plan.usdc, 6)} USDC` },
    { label: 'Initial price', value: `1 SOL = ${plan.price} USDC` },
    {
      label: 'Price risk',
      value:
        'Check the starting price. Arbitrage can remove value immediately.',
    },
    { label: 'Swap fee', value: '0.30%' },
    { label: 'Creator / deposit / withdraw fee', value: '0% / 0% / 0%' },
    { label: 'LP transfer fee', value: '0%' },
    {
      label: 'Initial LP',
      value: `${formatRawAmount(INITIAL_LP, LP_DECIMALS)} LP`,
    },
    { label: 'Pool', value: built.poolPda.toBase58() },
    { label: 'Pool admin', value: owner },
    { label: 'Trading', value: 'Opens when the seed lands' },
  ]
  const wrap = new VersionedTransaction(
    new TransactionMessage({
      payerKey: user,
      recentBlockhash: blockhash,
      instructions: buildWrapInstructions(user, plan.sol),
    }).compileToV0Message()
  )
  return [
    request(wrap, [
      { label: 'Step', value: `1 of ${built.transactions.length + 1}` },
      { label: 'Wrap', value: `${formatRawAmount(plan.sol, 9)} SOL to wSOL` },
      { label: 'If cancelled', value: 'Wrapped SOL stays in your wallet.' },
    ]),
    ...built.transactions.map((tx, i) =>
      request(
        tx,
        [
          {
            label: 'Step',
            value: `${i + 2} of ${built.transactions.length + 1}`,
          },
          ...rows,
        ],
        lpMint.toBase58()
      )
    ),
  ]
}
