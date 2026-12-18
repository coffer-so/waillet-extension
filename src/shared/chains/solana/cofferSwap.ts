import './bufferGlobal'

import {
  CofferBackendClient,
  CofferPoolClient,
  getConfig,
  MAINNET_V51_FACTORY_PROGRAMS,
} from '@coffer_so/sdk'
import type { PoolInfo, SwapQuote } from '@coffer_so/sdk'
import {
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'
import type { AddressLookupTableAccount } from '@solana/web3.js'
import { z } from 'zod'

import { ChainDictionary } from '@/shared/config/chains'
import { Env } from '@/shared/config/env'
import { SolanaMints } from '@/shared/constants/tokens'
import type { ActionIntent, SignRequest } from '@/shared/types/review'
import { formatRawAmount, parseDecimalAmount } from '@/shared/utils/amount'

import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  COFFER_POOL_PROGRAM_ID,
  COMPUTE_BUDGET_PROGRAM_ID,
  SYSTEM_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  TokenLayout,
  U64_MAX,
} from './constants'
import { toBase64 } from './encoding'
import { assertMainnet, getConnection } from './rpc'

type SwapIntent = Extract<ActionIntent, { family: 'coffer'; op: 'swap' }>

type Row = { label: string; value: string }
const details = Symbol('localCofferSwap')
type LocalSwap = Extract<SignRequest, { kind: 'solana.transaction' }> & {
  [details]?: { transaction: string; rows: Row[] }
}

export const getCofferSwapDetails = (
  request: SignRequest
): Row[] | undefined => {
  if (request.kind !== 'solana.transaction') return
  const summary = (request as LocalSwap)[details]
  if (summary?.transaction === request.transaction) return summary.rows
}

type SwapToken = { mint: string; decimals: number; native: boolean }

type SdkAmount = SwapQuote['amountOut']

type SdkAmountClass = new (value: string) => SdkAmount

export class UnknownTokenError extends Error {
  override name = 'UnknownTokenError'
  constructor(symbol: string) {
    super(`Unknown token: ${symbol}`)
  }
}

export class NoRouteError extends Error {
  override name = 'NoRouteError'
  constructor(message = 'No Coffer pool can route this swap') {
    super(message)
  }
}

export class InvalidAmountError extends Error {
  override name = 'InvalidAmountError'
  constructor(amount: string) {
    super(`Invalid amount: ${amount}`)
  }
}

const SwapTokenDictionary = {
  SOL: { mint: SolanaMints.wSOL, decimals: 9, native: true },
  WSOL: { mint: SolanaMints.wSOL, decimals: 9, native: false },
  USDC: { mint: SolanaMints.USDC, decimals: 6, native: false },
} as const satisfies Record<string, SwapToken>

const BPS_SCALE = 10_000n
const HUNDREDTHS_PER_BPS = 100

const InstructionTag = {
  createAssociatedIdempotent: 1,
  closeAccount: 9,
  initializeAccount3: 18,
} as const

const BackendPoolSchema = z.object({
  poolAddress: z.string(),
  programId: z.string().nullish(),
  tvlUsd: z.number().nullish(),
  poolEnabled: z.boolean().optional(),
  swapsEnabled: z.boolean().optional(),
  hidden: z.boolean().optional(),
  tokens: z.array(z.object({ mintAddress: z.string() })),
})

type BackendPool = z.infer<typeof BackendPoolSchema>

const resolveToken = (symbol: string): SwapToken => {
  const key = symbol.trim().toUpperCase()
  if (!Object.hasOwn(SwapTokenDictionary, key)) {
    throw new UnknownTokenError(symbol)
  }
  return SwapTokenDictionary[key as keyof typeof SwapTokenDictionary]
}

const parseAmount = (amount: string, decimals: number) => {
  let raw: bigint
  try {
    raw = parseDecimalAmount(amount, decimals)
  } catch {
    throw new InvalidAmountError(amount)
  }
  if (raw <= 0n || raw > U64_MAX) {
    throw new InvalidAmountError(amount)
  }
  return raw
}

const assertSlippage = (slippageBps: number) => {
  if (!Number.isInteger(slippageBps) || slippageBps < 0 || slippageBps > 100) {
    throw new RangeError(`Invalid slippage: ${slippageBps}`)
  }
}

const createSdkConfig = () =>
  getConfig('mainnet', {
    programs: MAINNET_V51_FACTORY_PROGRAMS,
    rpcEndpoints: [ChainDictionary.solana.rpcUrl],
    backendEndpoint: Env.cofferApiUrl,
  })

const readPools = (data: unknown): BackendPool[] =>
  (Array.isArray(data) ? data : []).flatMap((item) => {
    const parsed = BackendPoolSchema.safeParse(item)
    return parsed.success ? [parsed.data] : []
  })

const pickDeepestPool = (
  pools: BackendPool[],
  mintIn: string,
  mintOut: string
) => {
  const programId = COFFER_POOL_PROGRAM_ID.toBase58()
  const [deepest] = pools
    .filter((pool) => {
      const mints = pool.tokens.map(({ mintAddress }) => mintAddress)
      return (
        pool.programId === programId &&
        !pool.hidden &&
        pool.poolEnabled !== false &&
        pool.swapsEnabled !== false &&
        mints.includes(mintIn) &&
        mints.includes(mintOut)
      )
    })
    .sort((left, right) => (right.tvlUsd ?? 0) - (left.tvlUsd ?? 0))
  if (!deepest) {
    throw new NoRouteError()
  }
  return new PublicKey(deepest.poolAddress)
}

const findPool = async (mintIn: string, mintOut: string) => {
  const backend = new CofferBackendClient({ apiEndpoint: Env.cofferApiUrl })
  const result = await backend.getPoolsByTokenPair<unknown>(mintIn, mintOut)
  if (!result.ok) {
    throw new Error(result.error.humanMessage)
  }
  return pickDeepestPool(readPools(result.data), mintIn, mintOut)
}

const tokenIndex = (pool: PoolInfo, mint: string) => {
  const index = pool.tokens.findIndex((token) => token.mint.toBase58() === mint)
  if (index < 0) {
    throw new NoRouteError()
  }
  return index
}

const poolToken = (pool: PoolInfo, index: number) => {
  const token = pool.tokens[index]
  if (!token) {
    throw new NoRouteError()
  }
  return token
}

const toSdkAmount = (sample: SdkAmount, value: bigint): SdkAmount =>
  new (sample.constructor as SdkAmountClass)(value.toString())

const associatedTokenAddress = (
  owner: PublicKey,
  mint: PublicKey,
  tokenProgram: PublicKey
) =>
  PublicKey.findProgramAddressSync(
    [owner.toBuffer(), tokenProgram.toBuffer(), mint.toBuffer()],
    ASSOCIATED_TOKEN_PROGRAM_ID
  )[0]

const createAssociatedIdempotent = (
  owner: PublicKey,
  account: PublicKey,
  mint: PublicKey,
  tokenProgram: PublicKey
) =>
  new TransactionInstruction({
    programId: ASSOCIATED_TOKEN_PROGRAM_ID,
    keys: [
      { pubkey: owner, isSigner: true, isWritable: true },
      { pubkey: account, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: false, isWritable: false },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: tokenProgram, isSigner: false, isWritable: false },
    ],
    data: Buffer.from([InstructionTag.createAssociatedIdempotent]),
  })

const closeAccount = (
  owner: PublicKey,
  account: PublicKey,
  tokenProgram: PublicKey
) =>
  new TransactionInstruction({
    programId: tokenProgram,
    keys: [
      { pubkey: account, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: true, isWritable: false },
    ],
    data: Buffer.from([InstructionTag.closeAccount]),
  })

// The Coffer program accepts wallet-owned token accounts. Native legs use a
// fresh address created and closed atomically. No pre-existing WSOL account
// can be drained, even if an ATA is created between review and execution.
const temporaryWsol = async (owner: PublicKey, amount: bigint) => {
  const seed = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString(
    'hex'
  )
  const account = await PublicKey.createWithSeed(owner, seed, TOKEN_PROGRAM_ID)
  const rent = await getConnection().getMinimumBalanceForRentExemption(
    TokenLayout.accountSize,
    'confirmed'
  )
  if (
    !Number.isSafeInteger(rent) ||
    rent <= 0 ||
    rent > 10_000_000 ||
    amount + BigInt(rent) > BigInt(Number.MAX_SAFE_INTEGER)
  )
    throw new NoRouteError('Invalid native token account funding')
  const create = SystemProgram.createAccountWithSeed({
    fromPubkey: owner,
    basePubkey: owner,
    newAccountPubkey: account,
    programId: TOKEN_PROGRAM_ID,
    lamports: Number(amount + BigInt(rent)),
    space: TokenLayout.accountSize,
    seed,
  })
  const initialize = new TransactionInstruction({
    programId: TOKEN_PROGRAM_ID,
    keys: [
      { pubkey: account, isSigner: false, isWritable: true },
      {
        pubkey: new PublicKey(SolanaMints.wSOL),
        isSigner: false,
        isWritable: false,
      },
    ],
    data: Buffer.concat([
      Buffer.from([InstructionTag.initializeAccount3]),
      owner.toBuffer(),
    ]),
  })
  return { account, instructions: [create, initialize] }
}

const loadLookupTable = async (
  pool: PoolInfo
): Promise<AddressLookupTableAccount[]> => {
  if (pool.lookupTable.equals(PublicKey.default)) {
    return []
  }
  const { value } = await getConnection().getAddressLookupTable(
    pool.lookupTable
  )
  return value?.isActive() && value.key.equals(pool.lookupTable) ? [value] : []
}

export const buildCofferSwap = async (
  intent: SwapIntent,
  owner: string
): Promise<SignRequest[]> => {
  const tokenIn = resolveToken(intent.tokenIn)
  const tokenOut = resolveToken(intent.tokenOut)
  if (tokenIn.mint === tokenOut.mint) {
    throw new NoRouteError('Swap needs two different tokens')
  }
  const amountIn = parseAmount(intent.amount, tokenIn.decimals)
  assertSlippage(intent.slippageBps)
  const slippageHundredthsBps = intent.slippageBps * HUNDREDTHS_PER_BPS
  const user = new PublicKey(owner)
  if (!PublicKey.isOnCurve(user.toBytes()) || user.toBase58() !== owner)
    throw new NoRouteError('Invalid Solana wallet')

  const connection = getConnection()
  await assertMainnet(connection)
  const poolAddress = await findPool(tokenIn.mint, tokenOut.mint)
  const client = new CofferPoolClient({
    config: createSdkConfig(),
    poolAddress,
  })
  const synced = await client.sync()
  if (!synced.ok) {
    throw new Error(synced.error.humanMessage)
  }
  const pool = synced.data
  if (
    !pool.address.equals(poolAddress) ||
    !pool.poolEnabled ||
    !pool.swapsEnabled ||
    pool.layoutVersion !== 1 ||
    pool.hook ||
    pool.layoutDrift?.length
  ) {
    throw new NoRouteError('Unsupported or inactive Coffer pool')
  }
  const tokenInIndex = tokenIndex(pool, tokenIn.mint)
  const tokenOutIndex = tokenIndex(pool, tokenOut.mint)
  const inToken = poolToken(pool, tokenInIndex)
  const outToken = poolToken(pool, tokenOutIndex)
  if (
    inToken.decimals !== tokenIn.decimals ||
    outToken.decimals !== tokenOut.decimals ||
    !inToken.isActive ||
    outToken.sidelined ||
    [inToken, outToken].some(
      (t) =>
        !t.tokenProgram.equals(TOKEN_PROGRAM_ID) ||
        t.transferHookProgram ||
        t.pinnedDecimalsMismatch ||
        t.extensions?.length ||
        !t.vault.equals(
          associatedTokenAddress(poolAddress, t.mint, t.tokenProgram)
        )
    )
  )
    throw new NoRouteError('Invalid Coffer swap tokens')

  const sdkAmountIn = toSdkAmount(pool.lpTotalSupply, amountIn)
  const quoted = client.quoteSwap(tokenInIndex, tokenOutIndex, sdkAmountIn, {
    slippageHundredthsBps,
  })
  if (!quoted.ok) {
    throw new NoRouteError(quoted.error.humanMessage)
  }
  const quote = quoted.data
  const received = BigInt(quote.amountOutReceived.toString())
  const minAmountOut =
    (received * (BPS_SCALE - BigInt(intent.slippageBps))) / BPS_SCALE
  if (minAmountOut <= 0n || received > U64_MAX) {
    throw new NoRouteError('Swap output is too small')
  }
  if (
    quote.tokenInIndex !== tokenInIndex ||
    quote.tokenOutIndex !== tokenOutIndex ||
    BigInt(quote.amountIn.toString()) !== amountIn ||
    BigInt(quote.minAmountOut.toString()) !== minAmountOut ||
    quote.feeSource !== 'pool'
  )
    throw new NoRouteError('Coffer quote mismatch')

  const extra = await client.resolveSwapExtraAccounts({
    user,
    tokenInIndex,
    tokenOutIndex,
    amountIn: sdkAmountIn,
    amountOut: quote.amountOut,
  })
  if (!extra.ok) {
    throw new Error(extra.error.humanMessage)
  }
  if (extra.data.length) throw new NoRouteError('Unexpected swap accounts')
  const built = client.buildSwapTx({
    user,
    tokenInIndex,
    tokenOutIndex,
    amountIn: sdkAmountIn,
    minAmountOut: toSdkAmount(quote.amountOut, minAmountOut),
    slippageHundredthsBps,
    extraAccounts: extra.data,
    autoMigrate: false,
  })
  if (!built.ok) {
    throw new Error(built.error.humanMessage)
  }

  const inAccount = associatedTokenAddress(
    user,
    inToken.mint,
    inToken.tokenProgram
  )
  const outAccount = associatedTokenAddress(
    user,
    outToken.mint,
    outToken.tokenProgram
  )
  const [budget, swap] = built.data.instructions
  const expected = [
    poolAddress,
    inToken.mint,
    outToken.mint,
    inAccount,
    outAccount,
    inToken.vault,
    outToken.vault,
    user,
    TOKEN_PROGRAM_ID,
    TOKEN_PROGRAM_ID,
  ]
  if (
    built.data.instructions.length !== 2 ||
    !budget?.programId.equals(COMPUTE_BUDGET_PROGRAM_ID) ||
    budget.data.length !== 5 ||
    budget.data[0] !== 2 ||
    budget.data.readUInt32LE(1) > 1_400_000 ||
    budget.keys.length !== 0 ||
    !swap?.programId.equals(COFFER_POOL_PROGRAM_ID) ||
    swap.keys.length !== expected.length ||
    swap.keys.some(
      (key, index) =>
        !expected[index]?.equals(key.pubkey) || key.isSigner !== (index === 7)
    ) ||
    swap.data.length !== 26 ||
    swap.data.subarray(0, 8).toString('hex') !== 'f8c69e91e17587c8' ||
    swap.data.readBigUInt64LE(8) !== amountIn ||
    swap.data.readBigUInt64LE(16) !== minAmountOut ||
    swap.data[24] !== tokenInIndex ||
    swap.data[25] !== tokenOutIndex
  )
    throw new NoRouteError('Unexpected Coffer swap instruction')

  const temporary =
    tokenIn.native || tokenOut.native
      ? await temporaryWsol(user, tokenIn.native ? amountIn : 0n)
      : null
  if (temporary) {
    const position = tokenIn.native ? 3 : 4
    swap.keys[position] = {
      pubkey: temporary.account,
      isSigner: false,
      isWritable: true,
    }
  }
  const instructions = [
    budget,
    ...(temporary?.instructions ?? []),
    ...(tokenOut.native
      ? []
      : [
          createAssociatedIdempotent(
            user,
            outAccount,
            outToken.mint,
            TOKEN_PROGRAM_ID
          ),
        ]),
    swap,
    ...(temporary
      ? [closeAccount(user, temporary.account, TOKEN_PROGRAM_ID)]
      : []),
  ]

  const [lookupTables, { blockhash }] = await Promise.all([
    loadLookupTable(pool),
    connection.getLatestBlockhash('confirmed'),
  ])
  const message = new TransactionMessage({
    payerKey: user,
    recentBlockhash: blockhash,
    instructions,
  }).compileToV0Message(lookupTables)

  const bytes = new VersionedTransaction(message).serialize()
  if (bytes.length > 1232 || message.header.numRequiredSignatures !== 1)
    throw new NoRouteError('Invalid Coffer transaction')
  const transaction = toBase64(bytes)
  const rows = [
    { label: 'Coffer pool', value: poolAddress.toBase58() },
    {
      label: 'You pay',
      value: `${formatRawAmount(amountIn, tokenIn.decimals)} ${intent.tokenIn.toUpperCase()}`,
    },
    {
      label: 'Expected',
      value: `${formatRawAmount(received, tokenOut.decimals)} ${intent.tokenOut.toUpperCase()}`,
    },
    {
      label: 'Minimum',
      value: `${formatRawAmount(minAmountOut, tokenOut.decimals)} ${intent.tokenOut.toUpperCase()}`,
    },
  ]
  const request: LocalSwap = {
    kind: 'solana.transaction',
    source: { type: 'agent', chatSession: '' },
    transaction,
    submit: true,
    [details]: { transaction, rows },
  }
  return [request]
}
