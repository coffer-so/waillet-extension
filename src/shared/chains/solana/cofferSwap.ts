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
import { parseDecimalAmount } from '@/shared/utils/amount'

import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  KNOWN_PROGRAM_IDS,
  SYSTEM_PROGRAM_ID,
} from './constants'
import { toBase64 } from './encoding'
import { assertMainnet, getConnection } from './rpc'

type SwapIntent = Extract<ActionIntent, { family: 'coffer' }>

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
  syncNative: 17,
} as const

const BackendPoolSchema = z.object({
  poolAddress: z.string(),
  programId: z.string().nullish(),
  tvlUsd: z.number().nullish(),
  poolEnabled: z.boolean().optional(),
  swapsEnabled: z.boolean().optional(),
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
  if (raw <= 0n) {
    throw new InvalidAmountError(amount)
  }
  return raw
}

const assertSlippage = (slippageBps: number) => {
  if (
    !Number.isInteger(slippageBps) ||
    slippageBps < 0 ||
    BigInt(slippageBps) >= BPS_SCALE
  ) {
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
  const programId = MAINNET_V51_FACTORY_PROGRAMS.cofferPool.toBase58()
  const [deepest] = pools
    .filter((pool) => {
      const mints = pool.tokens.map(({ mintAddress }) => mintAddress)
      return (
        pool.programId === programId &&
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

const syncNative = (account: PublicKey, tokenProgram: PublicKey) =>
  new TransactionInstruction({
    programId: tokenProgram,
    keys: [{ pubkey: account, isSigner: false, isWritable: true }],
    data: Buffer.from([InstructionTag.syncNative]),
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

const wrapInstructions = (
  owner: PublicKey,
  token: SwapToken,
  account: PublicKey,
  tokenProgram: PublicKey,
  lamports: bigint
) =>
  token.native
    ? [
        createAssociatedIdempotent(
          owner,
          account,
          new PublicKey(token.mint),
          tokenProgram
        ),
        SystemProgram.transfer({
          fromPubkey: owner,
          toPubkey: account,
          lamports,
        }),
        syncNative(account, tokenProgram),
      ]
    : []

const loadLookupTable = async (
  pool: PoolInfo
): Promise<AddressLookupTableAccount[]> => {
  if (pool.lookupTable.equals(PublicKey.default)) {
    return []
  }
  const { value } = await getConnection().getAddressLookupTable(
    pool.lookupTable
  )
  return value ? [value] : []
}

const assertKnownPrograms = (instructions: TransactionInstruction[]) => {
  const unknown = instructions.find(
    ({ programId }) => !KNOWN_PROGRAM_IDS.has(programId.toBase58())
  )
  if (unknown) {
    throw new Error(`Unexpected program: ${unknown.programId.toBase58()}`)
  }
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
  if (pool.hook?.active) {
    throw new NoRouteError('The pool runs a hook this wallet does not support')
  }
  const tokenInIndex = tokenIndex(pool, tokenIn.mint)
  const tokenOutIndex = tokenIndex(pool, tokenOut.mint)

  const quoted = client.quoteSwap(tokenInIndex, tokenOutIndex, amountIn, {
    slippageHundredthsBps,
  })
  if (!quoted.ok) {
    throw new NoRouteError(quoted.error.humanMessage)
  }
  const quote = quoted.data
  const received = BigInt(quote.amountOutReceived.toString())
  const minAmountOut =
    (received * (BPS_SCALE - BigInt(intent.slippageBps))) / BPS_SCALE
  if (minAmountOut <= 0n) {
    throw new NoRouteError('Swap output is too small')
  }
  const sdkAmountIn = toSdkAmount(quote.amountOut, amountIn)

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
  const built = client.buildSwapTx({
    user,
    tokenInIndex,
    tokenOutIndex,
    amountIn: sdkAmountIn,
    minAmountOut: toSdkAmount(quote.amountOut, minAmountOut),
    slippageHundredthsBps,
    extraAccounts: extra.data,
  })
  if (!built.ok) {
    throw new Error(built.error.humanMessage)
  }

  const inToken = poolToken(pool, tokenInIndex)
  const outToken = poolToken(pool, tokenOutIndex)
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
  const instructions = [
    ...wrapInstructions(
      user,
      tokenIn,
      inAccount,
      inToken.tokenProgram,
      amountIn
    ),
    createAssociatedIdempotent(
      user,
      outAccount,
      outToken.mint,
      outToken.tokenProgram
    ),
    ...built.data.instructions,
    ...(tokenIn.native
      ? [closeAccount(user, inAccount, inToken.tokenProgram)]
      : []),
    ...(tokenOut.native
      ? [closeAccount(user, outAccount, outToken.tokenProgram)]
      : []),
  ]
  assertKnownPrograms(instructions)

  const [lookupTables, { blockhash }] = await Promise.all([
    loadLookupTable(pool),
    connection.getLatestBlockhash('confirmed'),
  ])
  const message = new TransactionMessage({
    payerKey: user,
    recentBlockhash: blockhash,
    instructions,
  }).compileToV0Message(lookupTables)

  return [
    {
      kind: 'solana.transaction',
      source: { type: 'agent', chatSession: '' },
      transaction: toBase64(new VersionedTransaction(message).serialize()),
      submit: true,
    },
  ]
}
