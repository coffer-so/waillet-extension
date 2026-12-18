import './bufferGlobal'

import {
  ComputeBudgetProgram,
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'
import type { AccountInfo } from '@solana/web3.js'
import { z } from 'zod'

import { SolanaMints } from '@/shared/constants/tokens'
import type { Review, SignRequest } from '@/shared/types/review'
import { formatRawAmount, parseDecimalAmount } from '@/shared/utils/amount'

import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  SYSTEM_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  TokenLayout,
  U64_MAX,
} from './constants'
import { fromBase64, toBase64 } from './encoding'
import { assertMainnet, getConnection } from './rpc'
import { findAssociatedTokenAddress } from './transfer'

// Jupiter V2, one exact-in route through the Raydium AMM v4 SOL/USDC pool.
// No remote account or instruction bytes are copied into a wallet transaction.
const JUPITER = new PublicKey('JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4')
const eventAuthority = () =>
  PublicKey.findProgramAddressSync(
    [Buffer.from('__event_authority')],
    JUPITER
  )[0]
const RAYDIUM = new PublicKey('675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8')
const POOL = new PublicKey('58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2')
const AUTHORITY = new PublicKey('5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1')
const SOL_VAULT = new PublicKey('DQyrAcCrDXQ7NeoqGgDCZwBvWDcYmFCjSb9JtteuvPpz')
const USDC_VAULT = new PublicKey('HLmqeL62xR1QoZ1HKKbXRrdN1p3phKpxRMb2VVopvBBz')
const SOL = new PublicKey(SolanaMints.wSOL)
const USDC = new PublicKey(SolanaMints.USDC)
// Jupiter's public example taker. Only used for a quote, never for signing.
const QUOTE_USER = new PublicKey('GkwFnmMDvn3HGMpJpWBg8tgJxr3NxNvg3AXxvXVPbRGJ')
const SCALE = 10_000n

type Intent = {
  tokenIn: string
  tokenOut: string
  amount: string
  slippageBps: number
}

type Details = { expected: string; minimum: string; slippageBps: number }
type RecordOfSwap = {
  transaction: string
  solIn: boolean
  amount: bigint
  minimum: bigint
  rent: bigint
  details: Details
}
const swaps = new WeakMap<SignRequest, RecordOfSwap>()
export const getJupiterSwapDetails = (request: SignRequest) =>
  swaps.get(request)?.details ?? null

export const acceptsJupiterReview = (
  request: SignRequest,
  review: Pick<Review, 'status' | 'warnings' | 'effects' | 'fee'>
) => {
  const swap = swaps.get(request)
  if (!swap) {
    // A copy must not silently lose the input/output guards on a local swap.
    if (
      request.kind !== 'solana.transaction' ||
      request.source.type !== 'agent'
    )
      return true
    try {
      const { message } = VersionedTransaction.deserialize(
        fromBase64(request.transaction)
      )
      return !message.compiledInstructions.some(({ programIdIndex }) =>
        message.staticAccountKeys[programIdIndex]?.equals(JUPITER)
      )
    } catch {
      return false
    }
  }
  if (
    request.kind !== 'solana.transaction' ||
    request.source.type !== 'agent' ||
    !request.submit ||
    request.transaction !== swap.transaction ||
    review.status !== 'ok' ||
    review.warnings.length !== 0 ||
    !review.fee ||
    review.fee.chain !== 'solana' ||
    review.fee.id !== 'native' ||
    review.fee.raw <= 0n ||
    review.fee.raw > 10_000n ||
    review.effects.length !== 2
  )
    return false
  let sol = 0n
  let usdc = 0n
  for (const effect of review.effects) {
    if (effect.type !== 'balance' || effect.token.chain !== 'solana')
      return false
    if (effect.token.id === 'native') sol += effect.delta
    else if (effect.token.id === SolanaMints.USDC) usdc += effect.delta
    else return false
  }
  return swap.solIn
    ? sol === -swap.amount - swap.rent && usdc >= swap.minimum
    : usdc === -swap.amount && sol >= swap.minimum
}

const ata = (owner: PublicKey, mint: PublicKey) =>
  findAssociatedTokenAddress(owner, mint, TOKEN_PROGRAM_ID)
const meta = (pubkey: PublicKey, isWritable = false, isSigner = false) => ({
  pubkey,
  isSigner,
  isWritable,
})

const swapKeys = (user: PublicKey, solIn: boolean, wrapped: PublicKey) => {
  const stable = ata(user, USDC)
  const src = meta(solIn ? wrapped : stable, true)
  const dst = meta(solIn ? stable : wrapped, true)
  return [
    meta(user, false, true),
    src,
    dst,
    meta(solIn ? SOL : USDC),
    meta(solIn ? USDC : SOL),
    meta(TOKEN_PROGRAM_ID),
    meta(TOKEN_PROGRAM_ID),
    meta(JUPITER),
    meta(eventAuthority()),
    meta(JUPITER),
    meta(RAYDIUM),
    meta(TOKEN_PROGRAM_ID),
    meta(POOL, true),
    meta(AUTHORITY),
    meta(SOL_VAULT, true),
    meta(USDC_VAULT, true),
    src,
    dst,
    meta(user),
  ]
}

const routeData = (amount: bigint, out: bigint, slippage: number) => {
  // route_v2 discriminator, in/quoted out, slippage, zero fee and positive
  // slippage fields. One RaydiumV2 step at 10000 bps, input 0 → output 1.
  const data = Buffer.alloc(39)
  data.set([187, 100, 250, 204, 49, 196, 175, 20])
  const view = new DataView(data.buffer, data.byteOffset, data.length)
  view.setBigUint64(8, amount, true)
  view.setBigUint64(16, out, true)
  view.setUint16(24, slippage, true)
  data.set([1, 0, 0, 0, 105, 16, 39, 0, 1], 30)
  return data
}

const atom = z.string().regex(/^[1-9]\d{0,19}$/)
const leg = z.object({
  inputMint: z.string(),
  outputMint: z.string(),
  inAmount: atom,
  outAmount: atom,
})
const responseSchema = leg.extend({
  otherAmountThreshold: atom,
  swapMode: z.literal('ExactIn'),
  slippageBps: z.number().int(),
  routePlan: z.tuple([
    z.object({
      percent: z.literal(100),
      bps: z.literal(10_000),
      swapInfo: leg.extend({
        ammKey: z.literal(POOL.toBase58()),
        label: z.literal('Raydium'),
      }),
    }),
  ]),
  swapInstruction: z.object({
    programId: z.literal(JUPITER.toBase58()),
    accounts: z
      .array(
        z.object({
          pubkey: z.string(),
          isSigner: z.boolean(),
          isWritable: z.boolean(),
        })
      )
      .length(19),
    data: z.string(),
  }),
  otherInstructions: z.array(z.never()).optional(),
  tipInstruction: z.null().optional(),
  cleanupInstruction: z.null().optional(),
  platformFee: z.null().optional(),
})

// Bound post-decompression bytes too, even if the server omits Content-Length.
const readQuote = async (response: Response): Promise<unknown> => {
  const reader = response.body?.getReader()
  if (!reader) throw new Error('Empty Jupiter quote.')
  const bytes = new Uint8Array(64 * 1024)
  let length = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (length + value.byteLength > bytes.length) {
      await reader.cancel()
      throw new Error('Oversized Jupiter quote.')
    }
    bytes.set(value, length)
    length += value.byteLength
  }
  try {
    return JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(
        bytes.subarray(0, length)
      )
    )
  } catch {
    throw new Error('Malformed Jupiter quote.')
  }
}

const quote = async (solIn: boolean, amount: bigint, slippage: number) => {
  const inputMint = (solIn ? SOL : USDC).toBase58()
  const outputMint = (solIn ? USDC : SOL).toBase58()
  const params = new URLSearchParams({
    inputMint,
    outputMint,
    amount: String(amount),
    slippageBps: String(slippage),
    mode: 'fast',
    dexes: 'Raydium',
    wrapAndUnwrapSol: 'false',
    dynamicSwap: 'false',
    taker: QUOTE_USER.toBase58(),
  })
  const res = await fetch('https://api.jup.ag/swap/v2/build?' + params, {
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(7000),
    cache: 'no-store',
  })
  if (!res.ok) throw new Error('Jupiter route unavailable. Try again shortly.')
  const parsed = responseSchema.safeParse(await readQuote(res))
  if (!parsed.success) throw new Error('Unsupported Jupiter route.')
  const q = parsed.data
  const out = BigInt(q.outAmount)
  const expected = swapKeys(QUOTE_USER, solIn, ata(QUOTE_USER, SOL))
  if (
    out > U64_MAX ||
    q.slippageBps !== slippage ||
    ![q, q.routePlan[0].swapInfo].every(
      (item) =>
        item.inputMint === inputMint &&
        item.outputMint === outputMint &&
        item.inAmount === String(amount) &&
        item.outAmount === q.outAmount
    ) ||
    BigInt(q.otherAmountThreshold) !== out - (out * BigInt(slippage)) / SCALE ||
    q.swapInstruction.data !== toBase64(routeData(amount, out, slippage)) ||
    !expected.every(({ pubkey, isSigner, isWritable }, i) => {
      const account = q.swapInstruction.accounts[i]
      return (
        account?.pubkey === pubkey.toBase58() &&
        account.isSigner === isSigner &&
        account.isWritable === isWritable
      )
    })
  )
    throw new Error('Jupiter quote does not match your swap.')
  return out
}

type Account = AccountInfo<Uint8Array> | null | undefined
const keyAt = (data: Uint8Array, offset: number, expected: PublicKey) =>
  expected.equals(new PublicKey(data.subarray(offset, offset + 32)))
const u64 = (bytes: Uint8Array, offset: number) =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.length).getBigUint64(
    offset,
    true
  )

const tokenBalance = (
  account: Account,
  mint: PublicKey,
  authority: PublicKey
) => {
  if (
    !account ||
    account.executable ||
    !account.owner.equals(TOKEN_PROGRAM_ID) ||
    account.data.length !== TokenLayout.accountSize ||
    !keyAt(account.data, TokenLayout.mint, mint) ||
    !keyAt(account.data, TokenLayout.owner, authority) ||
    account.data[TokenLayout.state] !== 1 ||
    account.data[TokenLayout.delegateOption] !== 0 ||
    account.data[TokenLayout.closeAuthorityOption] !== 0
  )
    throw new Error('Unexpected token account or authority.')
  return u64(account.data, TokenLayout.amount)
}

// Recompute exact-in output from a single confirmed RPC snapshot. An arbitrary
// low quote must never become the user's minimum even if it is self-consistent.
const poolOutput = (
  pool: Account,
  sol: Account,
  usdc: Account,
  solIn: boolean,
  amount: bigint
) => {
  if (
    !pool ||
    pool.executable ||
    !pool.owner.equals(RAYDIUM) ||
    pool.data.length !== 752 ||
    !keyAt(pool.data, 336, SOL_VAULT) ||
    !keyAt(pool.data, 368, USDC_VAULT) ||
    !keyAt(pool.data, 400, SOL) ||
    !keyAt(pool.data, 432, USDC)
  )
    throw new Error('Unexpected Raydium pool.')
  const fee = u64(pool.data, 176)
  const divisor = u64(pool.data, 184)
  const x = tokenBalance(sol, SOL, AUTHORITY) - u64(pool.data, 192)
  const y = tokenBalance(usdc, USDC, AUTHORITY) - u64(pool.data, 200)
  if (divisor === 0n || fee * SCALE > 30n * divisor || x <= 0n || y <= 0n)
    throw new Error('Invalid pool reserves or fees.')
  const net = amount - (amount * fee + divisor - 1n) / divisor
  const input = solIn ? x : y
  if (net <= 0n || amount * 100n > input)
    throw new Error('Amount too small or price impact too high.')
  return (net * (solIn ? y : x)) / (input + net)
}

const createUsdc = (user: PublicKey, stable: PublicKey) =>
  new TransactionInstruction({
    programId: ASSOCIATED_TOKEN_PROGRAM_ID,
    keys: [
      meta(user, true, true),
      meta(stable, true),
      meta(user),
      meta(USDC),
      meta(SYSTEM_PROGRAM_ID),
      meta(TOKEN_PROGRAM_ID),
    ],
    data: Buffer.from([1]),
  })

export const buildJupiterSwap = async (
  intent: Intent,
  owner: string
): Promise<SignRequest[]> => {
  const solIn = intent.tokenIn.toUpperCase() === 'SOL'
  const slippage = intent.slippageBps
  if (
    intent.tokenIn.toUpperCase() !== (solIn ? 'SOL' : 'USDC') ||
    intent.tokenOut.toUpperCase() !== (solIn ? 'USDC' : 'SOL') ||
    !Number.isInteger(slippage) ||
    slippage < 0 ||
    slippage > 100
  )
    throw new Error('Jupiter only supports SOL/USDC with up to 1% slippage.')
  const amount = parseDecimalAmount(intent.amount, solIn ? 9 : 6)
  if (amount <= 0n || amount > U64_MAX) throw new Error('Invalid swap amount.')
  const user = new PublicKey(owner)
  if (!PublicKey.isOnCurve(user) || user.toBase58() !== owner)
    throw new Error('Invalid Solana wallet.')
  const stable = ata(user, USDC)
  const rpc = getConnection()
  await assertMainnet(rpc)
  const [quoted, [pool, sol, usdc, wallet], rent] = await Promise.all([
    quote(solIn, amount, slippage),
    rpc.getMultipleAccountsInfo(
      [POOL, SOL_VAULT, USDC_VAULT, stable],
      'confirmed'
    ),
    rpc.getMinimumBalanceForRentExemption(TokenLayout.accountSize, 'confirmed'),
  ])
  if (!Number.isSafeInteger(rent) || rent <= 0 || rent > 10_000_000)
    throw new Error('Unexpected account rent.')
  const balance = wallet ? tokenBalance(wallet, USDC, user) : 0n
  if (!solIn && amount > balance) throw new Error('Insufficient USDC.')
  const live = poolOutput(pool, sol, usdc, solIn, amount)
  if (quoted * SCALE < live * 9975n || quoted * SCALE > live * 10025n)
    throw new Error('Jupiter quote is stale. Please refresh.')
  const out = quoted > live ? quoted : live
  const minimum = (out * (SCALE - BigInt(slippage))) / SCALE
  if (minimum <= 0n) throw new Error('Output too small.')

  // Only close a fresh account created atomically by this wallet. Never touch
  // the wallet's existing WSOL account or a remote cleanup instruction.
  const seed = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString(
    'hex'
  )
  const wrapped = await PublicKey.createWithSeed(user, seed, TOKEN_PROGRAM_ID)
  const funding = BigInt(rent) + (solIn ? amount : 0n)
  if (funding > BigInt(Number.MAX_SAFE_INTEGER))
    throw new Error('Amount too large.')
  const instructions = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }),
    SystemProgram.createAccountWithSeed({
      fromPubkey: user,
      basePubkey: user,
      seed,
      newAccountPubkey: wrapped,
      lamports: Number(funding),
      space: TokenLayout.accountSize,
      programId: TOKEN_PROGRAM_ID,
    }),
    new TransactionInstruction({
      programId: TOKEN_PROGRAM_ID,
      keys: [meta(wrapped, true), meta(SOL)],
      data: Buffer.from([18, ...user.toBytes()]), // InitializeAccount3
    }),
    ...(solIn && !wallet ? [createUsdc(user, stable)] : []),
    new TransactionInstruction({
      programId: JUPITER,
      keys: swapKeys(user, solIn, wrapped),
      data: routeData(amount, out, slippage),
    }),
    new TransactionInstruction({
      programId: TOKEN_PROGRAM_ID,
      keys: [meta(wrapped, true), meta(user, true), meta(user, false, true)],
      data: Buffer.from([9]), // CloseAccount
    }),
  ]
  const { blockhash } = await rpc.getLatestBlockhash('confirmed')
  const message = new TransactionMessage({
    payerKey: user,
    recentBlockhash: blockhash,
    instructions,
  }).compileToV0Message()
  const transaction = toBase64(new VersionedTransaction(message).serialize())
  const request: SignRequest = {
    kind: 'solana.transaction',
    source: { type: 'agent', chatSession: '' },
    transaction,
    submit: true,
  }
  const format = (raw: bigint) =>
    formatRawAmount(raw, solIn ? 6 : 9) + (solIn ? ' USDC' : ' SOL')
  swaps.set(request, {
    transaction,
    solIn,
    amount,
    minimum,
    rent: wallet ? 0n : BigInt(rent),
    details: {
      expected: format(out),
      minimum: format(minimum),
      slippageBps: slippage,
    },
  })
  return [request]
}
