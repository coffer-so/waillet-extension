import './bufferGlobal'

import { Buffer } from 'buffer'

import {
  ComputeBudgetProgram,
  PublicKey,
  SYSVAR_INSTRUCTIONS_PUBKEY,
  SYSVAR_RENT_PUBKEY,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'
import type { AccountInfo, AccountMeta } from '@solana/web3.js'

import { SolanaMints } from '@/shared/constants/tokens'
import type { Review, SignRequest } from '@/shared/types/review'
import { formatRawAmount, parseDecimalAmount } from '@/shared/utils/amount'

import {
  ASSOCIATED_TOKEN_PROGRAM_ID as ATA,
  SYSTEM_PROGRAM_ID as SYSTEM,
  TOKEN_PROGRAM_ID as TOKEN,
  U64_MAX,
} from './constants'
import { fromBase64, toBase64 } from './encoding'
import { assertMainnet, getConnection } from './rpc'

// Main market, variable-rate reserves only. Layouts and V2 account order from
// @kamino-finance/klend-sdk 14.1.1, src/@codegen/klend and src/utils/seeds.ts.
// Neither an API response nor chat text can supply transaction instructions.
const PROGRAM = new PublicKey('KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD')
const MARKET = new PublicKey('7u3HeHxYDLhnCoErrtycNokbQYbWGzLs6JSDqGAv5PfF')
const FARMS = new PublicKey('FarmsPZpWu9i7Kky8tPN37rs2TpmMrAZrC7S7vJa91Hr')
const RESERVES = {
  USDC: {
    key: new PublicKey('D6q6wuQSrifJKZYpR1M8R4YawnLDtDsMmWM1NbBmgJ59'),
    vault: new PublicKey('Bgq7trRgVMeq33yt235zM2onQ4bRDBsY5EWiTetF4qw6'),
    fee: new PublicKey('BbDUrk1bVtSixgQsPLBJFZEF7mwGstnD5joA1WzYvYFX'),
    collateral: new PublicKey('B8V6WVjPxW1UGwVDfxH2d2r8SyT4cqn7dQRK6XneVa7D'),
    escrow: new PublicKey('3DzjXRfxRm6iejfyyMynR4tScddaanrePJ1NJU2XnPPL'),
    farm: new PublicKey('JAvnB9AKtgPsTEoKmn24Bq64UMoYcrtWtq42HHBdsPkh'),
    mint: new PublicKey(SolanaMints.USDC),
    decimals: 6,
  },
  SOL: {
    key: new PublicKey('d4A2prbA2whesmvHaL88BH6Ewn5N4bTSU2Ze8P6Bc4Q'),
    vault: new PublicKey('GafNuUXj9rxGLn4y79dPu6MHSuPWeJR6UtTWuexpGh3U'),
    fee: new PublicKey('3JNof8s453bwG5UqiXBLJc77NRQXezYYEBbk3fqnoKph'),
    collateral: new PublicKey('2UywZrUdyqs5vDchy7fKQJKau2RVyuzBev2XKGPDSiX1'),
    escrow: new PublicKey('8NXMyRD91p3nof61BTkJvrfpGTASHygz1cUvc3HvwyGS'),
    farm: new PublicKey('955xWFhSDcDiUgUr4sBRtCpTLiMd4H5uZLAmgtP3R3sX'),
    mint: new PublicKey(SolanaMints.wSOL),
    decimals: 9,
  },
}
type Reserve = typeof RESERVES.USDC
type Snapshot = AccountInfo<Uint8Array> | null | undefined
export type KaminoIntent = {
  operation: 'supply' | 'withdraw' | 'borrow' | 'repay'
  asset: string
  amount: string
}

type Detail = { label: string; value: string }
const details = new WeakMap<
  SignRequest,
  {
    transaction: string
    rows: Detail[]
    operation: KaminoIntent['operation']
    native: boolean
    amount: bigint
    rent: bigint
  }
>()

export const getKaminoDetails = (
  request: SignRequest
): Detail[] | undefined => {
  const entry = details.get(request)
  if (
    !entry ||
    request.kind !== 'solana.transaction' ||
    !request.submit ||
    request.source.type !== 'agent' ||
    entry.transaction !== request.transaction
  )
    return undefined
  return entry.rows.map((row) => ({ ...row }))
}

// A replayed builder payload or a copied request cannot inherit a local review.
export const acceptsKaminoReview = (
  request: SignRequest,
  review: Pick<Review, 'status' | 'warnings' | 'effects' | 'fee'>
) => {
  const expected = details.get(request)
  if (!expected) {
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
        message.staticAccountKeys[programIdIndex]?.equals(PROGRAM)
      )
    } catch {
      return false
    }
  }
  if (
    !getKaminoDetails(request) ||
    review.status !== 'ok' ||
    review.warnings.length ||
    !review.fee ||
    review.fee.chain !== 'solana' ||
    review.fee.id !== 'native' ||
    review.fee.raw <= 0n ||
    review.fee.raw > 10_000n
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
  const { native, operation, amount, rent } = expected
  // Only permanent account setup is chargeable. WSOL rent is refunded atomically.
  if (native ? usdc !== 0n : sol !== -rent) return false
  const change = native ? sol + rent : usdc
  if (operation === 'supply') return change === -amount
  if (operation === 'repay') return change < 0n && change >= -amount
  if (operation === 'borrow') return change === amount
  // Receipt units round up. Reject stale or manipulated exchange rates.
  return change >= amount && change <= amount + 2n + amount / 10_000n
}

const tag = {
  metadata: [117, 169, 176, 69, 197, 23, 15, 162],
  obligation: [251, 10, 231, 76, 27, 11, 159, 96],
  farm: [136, 63, 15, 186, 211, 152, 168, 164],
  refresh: [2, 218, 138, 235, 79, 201, 25, 102],
  refreshObligation: [33, 132, 147, 228, 151, 192, 72, 89],
  supply: [216, 224, 191, 27, 204, 151, 102, 175],
  withdraw: [235, 52, 119, 152, 149, 197, 20, 7],
  borrow: [161, 128, 143, 245, 171, 199, 194, 6],
  repay: [116, 174, 213, 76, 180, 53, 210, 144],
}
const pda = (seed: string, key: PublicKey) =>
  PublicKey.findProgramAddressSync(
    [Buffer.from(seed), key.toBuffer()],
    PROGRAM
  )[0]
const read = (pubkey: PublicKey): AccountMeta => ({
  pubkey,
  isSigner: false,
  isWritable: false,
})
const write = (pubkey: PublicKey): AccountMeta => ({
  pubkey,
  isSigner: false,
  isWritable: true,
})
const ix = (
  prefix: number[],
  keys: AccountMeta[],
  data: Uint8Array = new Uint8Array()
) =>
  new TransactionInstruction({
    programId: PROGRAM,
    keys,
    data: Buffer.concat([Buffer.from(prefix), data]),
  })
const keyAt = (data: Uint8Array, offset: number) =>
  new PublicKey(data.subarray(offset, offset + 32))
const u64 = (data: Uint8Array, offset: number) =>
  new DataView(data.buffer, data.byteOffset, data.byteLength).getBigUint64(
    offset,
    true
  )
const u128 = (data: Uint8Array, offset: number) =>
  u64(data, offset) + (u64(data, offset + 8) << 64n)
const checked = (snapshot: Snapshot, prefix: number[], size: number) => {
  if (
    !snapshot ||
    snapshot.executable ||
    !snapshot.owner.equals(PROGRAM) ||
    snapshot.data.length !== size ||
    !prefix.every((v, i) => snapshot.data[i] === v)
  ) {
    throw new Error('Unrecognized Kamino account')
  }
  return snapshot.data
}
const loadReserve = (reserve: Reserve, snapshot: Snapshot) => {
  const d = checked(snapshot, [43, 242, 204, 202, 26, 247, 59, 127], 8624)
  // The original market reserves predate the derived vaults in newer markets.
  const { vault, fee, collateral, escrow } = reserve
  if (
    u64(d, 8) !== 1n ||
    !keyAt(d, 32).equals(MARKET) ||
    !keyAt(d, 64).equals(reserve.farm) ||
    !keyAt(d, 96).equals(SYSTEM) ||
    !keyAt(d, 128).equals(reserve.mint) ||
    !keyAt(d, 160).equals(vault) ||
    !keyAt(d, 192).equals(fee) ||
    u64(d, 272) !== BigInt(reserve.decimals) ||
    !keyAt(d, 408).equals(TOKEN) ||
    !keyAt(d, 2560).equals(collateral) ||
    !keyAt(d, 2600).equals(escrow) ||
    d[4856] !== 0 ||
    d[4864] !== 0
  ) {
    throw new Error('Unexpected or inactive Kamino reserve')
  }
  // These two reserves use Scope only. Reject oracle changes pending review.
  const scope = new PublicKey('3t4JZcueEzTbVP6kLxXrL3VpWx45jDer4eqysweBchNH')
  if (
    !keyAt(d, 5112).equals(scope) ||
    [5160, 5192, 5224].some((o) => !keyAt(d, o).equals(SYSTEM))
  ) {
    throw new Error('Unexpected Kamino oracle')
  }
  const refresh = ix(tag.refresh, [
    write(reserve.key),
    read(MARKET),
    read(PROGRAM),
    read(PROGRAM),
    read(PROGRAM),
    read(scope),
  ])
  return { ...reserve, refresh, d }
}

// Withdraw expects receipt units. Keep the 60-bit fixed point precision, round
// up to the next cToken and reject the SDK's full-withdraw sentinel.
const receiptAmount = (d: Uint8Array, amount: bigint) => {
  const supply =
    (u64(d, 224) << 60n) +
    u128(d, 232) -
    u128(d, 344) -
    u128(d, 360) -
    u128(d, 376)
  const minted = u64(d, 2592)
  if (supply <= 0n || !minted || minted << 60n > supply)
    throw new Error('Invalid Kamino exchange rate')
  return (((amount * minted) << 60n) + supply - 1n) / supply
}

const positions = (snapshot: Snapshot, owner: PublicKey) => {
  if (!snapshot) return { deposits: [], debts: [] }
  const d = checked(snapshot, [168, 206, 141, 106, 88, 76, 172, 167], 3344)
  if (
    u64(d, 8) !== 0n ||
    !keyAt(d, 32).equals(MARKET) ||
    !keyAt(d, 64).equals(owner) ||
    d[2285] !== 0 ||
    !keyAt(d, 2288).equals(SYSTEM) ||
    d[2324] !== 0
  ) {
    throw new Error('Only standard Kamino main market positions are supported')
  }
  const list = (start: number, stride: number, count: number) =>
    Array.from({ length: count }, (_, i) =>
      keyAt(d, start + i * stride)
    ).filter((key) => !key.equals(SYSTEM))
  const deposits = list(96, 136, 8)
  const debts = list(1208, 200, 5)
  if (
    [...deposits, ...debts].some(
      (key) => !Object.values(RESERVES).some((r) => r.key.equals(key))
    )
  ) {
    throw new Error('This position includes unsupported Kamino reserves')
  }
  return { deposits, debts }
}

export const buildKamino = async (
  intent: KaminoIntent,
  owner: string
): Promise<SignRequest[]> => {
  const { operation } = intent
  const symbol = intent.asset.toUpperCase()
  if (
    (symbol !== 'USDC' && symbol !== 'SOL') ||
    !['supply', 'borrow', 'repay', 'withdraw'].includes(operation)
  ) {
    throw new Error('Unsupported Kamino request')
  }
  const target = RESERVES[symbol]
  const amount = parseDecimalAmount(intent.amount, target.decimals)
  if (amount <= 0n || amount >= U64_MAX)
    throw new Error('Invalid Kamino amount')
  const user = new PublicKey(owner)
  if (!PublicKey.isOnCurve(user.toBytes())) throw new Error('Invalid wallet')
  const signer = { ...write(user), isSigner: true }
  const metadata = pda('user_meta', user)
  const obligation = PublicKey.findProgramAddressSync(
    [
      Buffer.of(0),
      Buffer.of(0),
      user.toBuffer(),
      MARKET.toBuffer(),
      SYSTEM.toBuffer(),
      SYSTEM.toBuffer(),
    ],
    PROGRAM
  )[0]
  const ata = PublicKey.findProgramAddressSync(
    [user.toBuffer(), TOKEN.toBuffer(), target.mint.toBuffer()],
    ATA
  )[0]
  const connection = getConnection()
  await assertMainnet(connection)
  const [position, meta, account, usdc, sol] =
    await connection.getMultipleAccountsInfo(
      [obligation, metadata, ata, RESERVES.USDC.key, RESERVES.SOL.key],
      'confirmed'
    )
  if (position === undefined || meta === undefined || account === undefined)
    throw new Error('Incomplete Kamino snapshot')
  const { deposits, debts } = positions(position, user)
  const includes = (keys: PublicKey[]) =>
    keys.some((key) => key.equals(target.key))
  if (operation === 'withdraw' && !includes(deposits))
    throw new Error('No matching Kamino deposit')
  if (operation === 'borrow' && !deposits.length)
    throw new Error('Supply Kamino collateral first')
  if (operation === 'repay' && !includes(debts))
    throw new Error('No matching Kamino debt')
  const market = read(MARKET)
  const ob = write(obligation)
  const authority = read(pda('lma', MARKET))
  const rent = read(SYSVAR_RENT_PUBKEY)
  const system = read(SYSTEM)
  const none = read(PROGRAM)
  const instructions = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 850_000 }),
  ]
  const setupSizes: number[] = []
  if (!meta) {
    if (position) throw new Error('Missing Kamino owner metadata')
    setupSizes.push(1032)
    instructions.push(
      ix(
        tag.metadata,
        [signer, signer, write(metadata), none, rent, system],
        SYSTEM.toBytes()
      )
    )
  } else {
    const data = checked(meta, [157, 214, 220, 235, 98, 135, 171, 28], 1032)
    if (!keyAt(data, 80).equals(user) || !keyAt(data, 8).equals(SYSTEM))
      throw new Error('Unsupported Kamino metadata')
  }
  if (!position) {
    setupSizes.push(3344)
    instructions.push(
      ix(
        tag.obligation,
        [
          signer,
          signer,
          ob,
          market,
          system,
          system,
          read(metadata),
          rent,
          system,
        ],
        Buffer.of(0, 0)
      )
    )
  }

  const reserve = loadReserve(target, symbol === 'SOL' ? sol : usdc)
  const native = symbol === 'SOL'
  const paying = operation === 'supply' || operation === 'repay'
  const token = read(TOKEN)
  const wallet = write(ata)
  const mint = read(target.mint)
  // Never reuse or close an existing WSOL account. Non-idempotent creation
  // prevents a pre-existing ATA being closed even if it races the snapshot.
  if (native && account)
    throw new Error(
      'An existing wrapped SOL account must be unwrapped separately'
    )
  if (!account) {
    if (!native && paying) throw new Error('No USDC account available')
    if (!native) setupSizes.push(165)
    instructions.push(
      new TransactionInstruction({
        programId: ATA,
        keys: [signer, wallet, read(user), mint, system, token],
        data: Buffer.of(0),
      })
    )
  } else if (
    !account.owner.equals(TOKEN) ||
    account.data.length !== 165 ||
    !keyAt(account.data, 0).equals(target.mint) ||
    !keyAt(account.data, 32).equals(user) ||
    account.data[108] !== 1 ||
    (paying && u64(account.data, 64) < amount)
  ) {
    throw new Error('Invalid or insufficient USDC balance')
  }
  if (native && paying) {
    instructions.push(
      SystemProgram.transfer({
        fromPubkey: user,
        toPubkey: ata,
        lamports: amount,
      }),
      new TransactionInstruction({
        programId: TOKEN,
        keys: [wallet],
        data: Buffer.of(17),
      })
    )
  }
  const other = native ? RESERVES.USDC : RESERVES.SOL
  if ([...deposits, ...debts].some((key) => key.equals(other.key))) {
    instructions.push(loadReserve(other, native ? usdc : sol).refresh)
  }
  const lending = operation === 'supply' || operation === 'withdraw'
  const farm = keyAt(reserve.d, lending ? 64 : 96)
  const farms = [none, none]
  const key = write(target.key)
  if (!farm.equals(SYSTEM)) {
    const farmUser = PublicKey.findProgramAddressSync(
      [Buffer.from('user'), farm.toBuffer(), obligation.toBuffer()],
      FARMS
    )[0]
    const existing = await connection.getAccountInfo(farmUser, 'confirmed')
    if (existing && !existing.owner.equals(FARMS))
      throw new Error('Unexpected Kamino farm owner')
    if (!existing) {
      setupSizes.push(920)
      instructions.push(
        ix(
          tag.farm,
          [
            signer,
            read(user),
            ob,
            authority,
            key,
            write(farm),
            write(farmUser),
            market,
            read(FARMS),
            rent,
            system,
          ],
          Buffer.of(lending ? 0 : 1)
        )
      )
    }
    farms.splice(0, 2, write(farmUser), write(farm))
  }
  instructions.push(
    reserve.refresh,
    ix(tag.refreshObligation, [
      market,
      ob,
      ...deposits.map(write),
      ...debts.map(write),
    ])
  )
  const vault = write(reserve.vault)
  const sysvar = read(SYSVAR_INSTRUCTIONS_PUBKEY)
  const start = [signer, ob, market]
  const end = [token, sysvar, ...farms]
  const instructionAmount =
    operation === 'withdraw' ? receiptAmount(reserve.d, amount) : amount
  const args = Buffer.alloc(8)
  new DataView(args.buffer, args.byteOffset, 8).setBigUint64(
    0,
    instructionAmount,
    true
  )
  if (lending) {
    const escrow = write(reserve.escrow)
    const supply = operation === 'supply'
    instructions.push(
      ix(
        tag[operation],
        [
          ...start,
          authority,
          key,
          mint,
          supply ? vault : escrow,
          write(reserve.collateral),
          supply ? escrow : vault,
          wallet,
          none,
          token,
          ...end,
          read(FARMS),
        ],
        args
      )
    )
  } else if (operation === 'borrow') {
    instructions.push(
      ix(
        tag.borrow,
        [
          ...start,
          authority,
          key,
          mint,
          vault,
          write(reserve.fee),
          wallet,
          none,
          ...end,
          read(FARMS),
        ],
        args
      )
    )
  } else {
    instructions.push(
      ix(
        tag.repay,
        [...start, key, mint, vault, wallet, ...end, authority, read(FARMS)],
        args
      )
    )
  }
  if (native) {
    instructions.push(
      new TransactionInstruction({
        programId: TOKEN,
        keys: [wallet, write(user), signer],
        data: Buffer.of(9),
      })
    )
  }
  const [{ blockhash }, rents] = await Promise.all([
    connection.getLatestBlockhash('confirmed'),
    Promise.all(
      setupSizes.map((size) =>
        connection.getMinimumBalanceForRentExemption(size, 'confirmed')
      )
    ),
  ])
  if (
    rents.some(
      (value) =>
        !Number.isSafeInteger(value) || value <= 0 || value > 30_000_000
    )
  )
    throw new Error('Unexpected Kamino account rent')
  const accountRent = rents.reduce((sum, value) => sum + BigInt(value), 0n)
  const message = new TransactionMessage({
    payerKey: user,
    recentBlockhash: blockhash,
    instructions,
  }).compileToV0Message()
  const wire = new VersionedTransaction(message).serialize()
  if (wire.length > 1232 || message.header.numRequiredSignatures !== 1)
    throw new Error('Unsupported Kamino transaction')
  const request: SignRequest = {
    kind: 'solana.transaction',
    source: { type: 'agent', chatSession: '' },
    transaction: toBase64(wire),
    submit: true,
  }
  const labels = {
    supply: 'Supply',
    borrow: 'Borrow',
    repay: 'Repay up to',
    withdraw: 'Target withdrawal',
  }
  const rows: Detail[] = [
    { label: 'Market', value: 'Kamino Main Market' },
    {
      label: labels[operation],
      value: formatRawAmount(amount, target.decimals) + ' ' + symbol,
    },
  ]
  if (operation === 'withdraw') {
    // Both pinned collateral mints use six decimals, including the SOL receipt.
    rows.push({
      label: 'Redeem',
      value: formatRawAmount(instructionAmount, 6) + ' c' + symbol,
    })
    rows.push({
      label: 'Settlement',
      value: 'Final proceeds depend on the exchange rate.',
    })
  }
  if (operation === 'borrow' || (operation === 'withdraw' && debts.length)) {
    rows.push({
      label: 'Liquidation risk',
      value:
        operation === 'borrow'
          ? 'Variable interest accrues. Collateral can be liquidated.'
          : 'Withdrawing collateral reduces your safety margin.',
    })
  }
  if (accountRent > 0n)
    rows.push({
      label: 'Account rent',
      value: formatRawAmount(accountRent, 9) + ' SOL',
    })
  details.set(request, {
    transaction: request.transaction,
    rows,
    operation,
    native,
    amount,
    rent: accountRent,
  })
  return [request]
}
