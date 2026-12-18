import './bufferGlobal'

import {
  CofferPoolClient,
  decodePoolAccount,
  getConfig,
  LP_DECIMALS,
  MAINNET_V51_FACTORY_PROGRAMS,
  PLANNED_ZAP_DISCRIMINATOR_HEX,
  validatePlannedZapLpMint,
} from '@coffer_so/sdk'
import type { PoolInfo, SdkResult } from '@coffer_so/sdk'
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
  COFFER_SINGLE_TOKEN_PROGRAM_ID,
  COMPUTE_BUDGET_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_IDS,
  U64_MAX,
} from './constants'
import { toBase64 } from './encoding'
import { assertMainnet, getConnection } from './rpc'
import { findAssociatedTokenAddress } from './transfer'

type Intent = {
  operation: 'deposit' | 'withdraw'
  pool: string
  amount: string
  asset: string
}
type Row = { label: string; value: string }
type Amount = PoolInfo['lpTotalSupply']
type AmountConstructor = new (value: string) => Amount
const details = Symbol('localCofferLiquidity')
type LocalRequest = Extract<SignRequest, { kind: 'solana.transaction' }> & {
  [details]?: { transaction: string; rows: Row[] }
}

// Only locally constructed requests get a summary. The chat adds a new source
// using object spread, which preserves symbols but JSON cannot supply one.
export const getLiquidityDetails = (
  request: SignRequest
): Row[] | undefined => {
  if (request.kind !== 'solana.transaction') return
  const summary = (request as LocalRequest)[details]
  if (summary?.transaction === request.transaction) return summary.rows
}

const unwrap = <T>(result: SdkResult<T>) => {
  if (!result.ok) throw new Error(result.error.humanMessage)
  return result.data
}

const amountOf = (text: string, decimals: number) => {
  const amount = parseDecimalAmount(text, decimals)
  if (amount <= 0n || amount > U64_MAX) throw new Error('Invalid LP amount')
  return amount
}

const asAmount = (sample: Amount, value: bigint): Amount =>
  new (sample.constructor as AmountConstructor)(value.toString())

const minimum = (value: bigint) => {
  if (value === 0n) return 0n
  const floor = (value * 995n) / 1000n
  return floor > 0n ? floor : 1n
}

const validatePool = (pool: PoolInfo, address: PublicKey) => {
  if (
    !pool.address.equals(address) ||
    !pool.poolEnabled ||
    pool.layoutVersion !== 1 ||
    pool.layoutDrift?.length ||
    pool.hook ||
    pool.unsupportedTokenIndices?.length ||
    pool.tokens.length !== pool.tokenCount ||
    pool.tokenCount < 2 ||
    pool.tokenCount > 10 ||
    new Set(pool.tokens.map((t) => t.mint.toBase58())).size !==
      pool.tokenCount ||
    pool.tokens.some(
      (t, i) =>
        t.index !== i ||
        t.mint.equals(pool.lpMint) ||
        !TOKEN_PROGRAM_IDS.has(t.tokenProgram.toBase58()) ||
        t.missingMint ||
        t.transferHookProgram ||
        t.pinnedDecimalsMismatch ||
        t.extensions?.includes(14)
    )
  )
    throw new Error('Unsupported or inactive Coffer pool')
}

const deposit = async (
  client: CofferPoolClient,
  pool: PoolInfo,
  user: PublicKey,
  intent: Intent,
  rows: Row[]
) => {
  const asset = intent.asset.toUpperCase()
  if (!['USDC', 'SOL', 'WSOL'].includes(asset) || !pool.swapsEnabled)
    throw new Error('Unsupported Coffer deposit')
  const mint = new PublicKey(
    asset === 'USDC' ? SolanaMints.USDC : SolanaMints.wSOL
  )
  const token = pool.tokens.find((t) => t.mint.equals(mint))
  const decimals = asset === 'USDC' ? 6 : 9
  if (
    !token ||
    token.decimals !== decimals ||
    !token.tokenProgram.equals(TOKEN_PROGRAM_ID)
  )
    throw new Error('Input token does not match the Coffer pool')
  const amount = amountOf(intent.amount, decimals)
  const zap = client.plannedZap
  const quote = unwrap(
    await zap.quote(token.index, amount, {
      slippageHundredthsBps: 5000,
      validForSlots: 120,
    })
  )
  const raw = decodePoolAccount(Buffer.from(quote.snapshots.pool.data))
  const minLp = minimum(BigInt(quote.estimatedLp.toString()))
  if (
    !raw.hookProgram.equals(PublicKey.default) ||
    raw.layoutVersion !== 1 ||
    !quote.layout.pool.equals(pool.address) ||
    !quote.layout.cofferPoolProgram.equals(COFFER_POOL_PROGRAM_ID) ||
    !quote.layout.lpMint.equals(pool.lpMint) ||
    quote.tokenInIndex !== token.index ||
    !quote.layout.mints[token.index]?.equals(mint) ||
    BigInt(quote.amountIn.toString()) !== amount ||
    minLp <= 0n ||
    BigInt(quote.minimumLp.toString()) !== minLp
  )
    throw new Error('Coffer deposit quote mismatch')
  const extra = unwrap(await zap.resolveExtraAccounts(quote, user))
  if (extra.hookAccounts?.length || extra.token2022Accounts?.length)
    throw new Error('Coffer liquidity requires unsupported extra accounts')
  const instructions = zap.ensureUserTokenAccountIxs(quote, user)
  const liquidity = unwrap(zap.buildTx(quote, user))
  const data = liquidity.instructions.at(-1)?.data
  if (
    !data ||
    data.length !== 77 + 8 * pool.tokenCount ||
    data.subarray(0, 8).toString('hex') !== PLANNED_ZAP_DISCRIMINATOR_HEX ||
    data.readBigUInt64LE(8) !== amount ||
    data[16] !== token.index ||
    data.readBigUInt64LE(17) !== minLp ||
    data.readUInt32LE(25) !== pool.tokenCount ||
    data.readBigUInt64LE(data.length - 8) !== quote.plan.validUntilSlot
  )
    throw new Error('Coffer deposit did not match the quote')
  rows.push({ label: 'Minimum LP', value: formatRawAmount(minLp, LP_DECIMALS) })
  return {
    instructions: [...instructions, ...liquidity.instructions],
    wrap: asset === 'SOL' ? amount : 0n,
  }
}

const withdraw = async (
  client: CofferPoolClient,
  pool: PoolInfo,
  user: PublicKey,
  intent: Intent,
  rows: Row[]
) => {
  if (intent.asset.toUpperCase() !== 'LP')
    throw new Error('Specify the amount of LP to withdraw')
  const account = await getConnection().getAccountInfo(pool.lpMint, 'confirmed')
  if (!account || !pool.lpTokenProgram?.equals(account.owner))
    throw new Error('Coffer LP mint unavailable')
  const lp = validatePlannedZapLpMint(
    pool.lpMint,
    account.owner,
    account.data,
    pool.address
  )
  if (!lp.isInitialized || lp.decimals !== LP_DECIMALS)
    throw new Error('Invalid Coffer LP mint')
  const lpAmount = asAmount(
    pool.lpTotalSupply,
    amountOf(intent.amount, lp.decimals)
  )
  const quote = unwrap(client.quoteRemove(lpAmount))
  const minimumTokenAmounts = quote.receivedAmounts.map((value, i) => {
    const token = pool.tokens[i]
    if (!token) throw new Error('Invalid Coffer withdrawal quote')
    const floor = minimum(BigInt(value.toString()))
    const mint = token.mint.toBase58()
    const asset =
      mint === SolanaMints.wSOL
        ? 'WSOL'
        : mint === SolanaMints.USDC
          ? 'USDC'
          : mint
    if (floor > 0n)
      rows.push({
        label: 'Minimum received',
        value: `${formatRawAmount(floor, token.decimals)} ${asset}`,
      })
    return asAmount(value, floor)
  })
  if (
    minimumTokenAmounts.length !== pool.tokenCount ||
    minimumTokenAmounts.every((v) => v.toString() === '0')
  )
    throw new Error('Withdrawal pays no tokens')
  const built = unwrap(
    client.buildRemoveLiquidityTx({
      user,
      lpAmount,
      minimumTokenAmounts,
      autoMigrate: false,
    })
  )
  // Anchor remove_liquidity discriminator, LP amount, and Borsh Vec<u64>.
  const data = built.instructions.at(-1)?.data
  if (
    !data ||
    data.length !== 20 + 8 * pool.tokenCount ||
    data.subarray(0, 8).toString('hex') !== '5055d14818ceb16c' ||
    data.readBigUInt64LE(8) !== BigInt(lpAmount.toString()) ||
    data.readUInt32LE(16) !== pool.tokenCount ||
    minimumTokenAmounts.some(
      (v, i) => data.readBigUInt64LE(20 + i * 8) !== BigInt(v.toString())
    )
  )
    throw new Error('Coffer withdrawal did not match the quote')
  return { instructions: built.instructions, wrap: 0n }
}

// Leave existing WSOL untouched except for the exact deposit. Never close an
// existing wallet account or unwrap an unrelated balance on exit.
const wrapSol = (user: PublicKey, lamports: bigint) => {
  const ata = findAssociatedTokenAddress(
    user,
    new PublicKey(SolanaMints.wSOL),
    TOKEN_PROGRAM_ID
  )
  return [
    SystemProgram.transfer({ fromPubkey: user, toPubkey: ata, lamports }),
    new TransactionInstruction({
      programId: TOKEN_PROGRAM_ID,
      keys: [{ pubkey: ata, isSigner: false, isWritable: true }],
      data: Buffer.from([17]),
    }),
  ]
}

export const buildCofferLiquidity = async (
  intent: Intent,
  owner: string
): Promise<SignRequest[]> => {
  const user = new PublicKey(owner)
  const poolAddress = new PublicKey(intent.pool)
  if (
    !PublicKey.isOnCurve(user.toBytes()) ||
    user.toBase58() !== owner ||
    poolAddress.toBase58() !== intent.pool ||
    poolAddress.equals(PublicKey.default) ||
    !['deposit', 'withdraw'].includes(intent.operation)
  )
    throw new Error('Invalid Coffer liquidity request')
  const connection = getConnection()
  await assertMainnet(connection)
  const config = getConfig('mainnet', {
    programs: MAINNET_V51_FACTORY_PROGRAMS,
    rpcEndpoints: [ChainDictionary.solana.rpcUrl],
  })
  const client = new CofferPoolClient({ config, poolAddress })
  const pool = unwrap(await client.sync())
  validatePool(pool, poolAddress)
  const rows = [
    { label: 'Coffer pool', value: intent.pool },
    {
      label: intent.operation === 'deposit' ? 'Deposit' : 'Burn',
      value: `${intent.amount} ${intent.asset.toUpperCase()}`,
    },
  ]
  const isDeposit = intent.operation === 'deposit'
  const action = isDeposit ? deposit : withdraw
  const { instructions, wrap } = await action(client, pool, user, intent, rows)
  const program = isDeposit
    ? COFFER_SINGLE_TOKEN_PROGRAM_ID
    : COFFER_POOL_PROGRAM_ID
  const last = instructions.at(-1)
  if (
    !last?.programId.equals(program) ||
    !last.keys[0]?.pubkey.equals(poolAddress) ||
    !last.keys[1]?.pubkey.equals(pool.lpMint) ||
    !last.keys[3]?.pubkey.equals(user) ||
    !last.keys[3].isSigner ||
    instructions
      .slice(0, -1)
      .some(
        (ix) =>
          !(
            ix.programId.equals(COMPUTE_BUDGET_PROGRAM_ID) &&
            ix.data.length === 5 &&
            ix.data[0] === 2 &&
            ix.data.readUInt32LE(1) <= 1_400_000
          ) &&
          !(
            ix.programId.equals(ASSOCIATED_TOKEN_PROGRAM_ID) &&
            ix.data.length === 1 &&
            ix.data[0] === 1 &&
            ix.keys[0]?.pubkey.equals(user) &&
            ix.keys[2]?.pubkey.equals(user)
          )
      )
  )
    throw new Error('Unexpected Coffer liquidity instruction')
  if (wrap > 0n) instructions.splice(-1, 0, ...wrapSol(user, wrap))
  const [{ blockhash }, lookup] = await Promise.all([
    connection.getLatestBlockhash('confirmed'),
    pool.lookupTable.equals(PublicKey.default)
      ? null
      : connection.getAddressLookupTable(pool.lookupTable),
  ])
  const table = lookup?.value
  const message = new TransactionMessage({
    payerKey: user,
    recentBlockhash: blockhash,
    instructions,
  }).compileToV0Message(table?.isActive() ? [table] : [])
  if (
    message.header.numRequiredSignatures !== 1 ||
    !message.staticAccountKeys[0]?.equals(user)
  )
    throw new Error('Unexpected Coffer signer')
  const bytes = new VersionedTransaction(message).serialize()
  if (bytes.length > 1232)
    throw new Error('Coffer liquidity transaction too large')
  const transaction = toBase64(bytes)
  const request: LocalRequest = {
    kind: 'solana.transaction',
    source: { type: 'agent', chatSession: '' },
    transaction,
    submit: true,
    [details]: { transaction, rows },
  }
  return [request]
}
