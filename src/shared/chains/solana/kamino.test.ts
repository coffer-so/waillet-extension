import {
  PublicKey,
  SYSVAR_INSTRUCTIONS_PUBKEY,
  SYSVAR_RENT_PUBKEY,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'

import { SolanaMints, TokenDictionary } from '@/shared/constants/tokens'
import type { Review } from '@/shared/types/review'

import { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID } from './constants'
import { fromBase64 } from './encoding'
import { acceptsKaminoReview, buildKamino, getKaminoDetails } from './kamino'
import type { KaminoIntent } from './kamino'
import {
  accountInfo,
  encodeTokenAccount,
  FIXED_BLOCKHASH,
} from './testFixtures'

const rpc = vi.hoisted(() => ({
  getMultipleAccountsInfo: vi.fn(),
  getAccountInfo: vi.fn(),
  getLatestBlockhash: vi.fn(),
  getMinimumBalanceForRentExemption: vi.fn(),
}))
vi.mock('./rpc', () => ({ getConnection: () => rpc, assertMainnet: vi.fn() }))

const program = new PublicKey('KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD')
const owner = new PublicKey(Uint8Array.from([0x58, ...Array(31).fill(0x66)]))
const market = new PublicKey('7u3HeHxYDLhnCoErrtycNokbQYbWGzLs6JSDqGAv5PfF')
const usdc = new PublicKey('D6q6wuQSrifJKZYpR1M8R4YawnLDtDsMmWM1NbBmgJ59')
const sol = new PublicKey('d4A2prbA2whesmvHaL88BH6Ewn5N4bTSU2Ze8P6Bc4Q')
const sys = PublicKey.default
const obligation = PublicKey.findProgramAddressSync(
  [
    Uint8Array.of(0),
    Uint8Array.of(0),
    owner.toBytes(),
    market.toBytes(),
    sys.toBytes(),
    sys.toBytes(),
  ],
  program
)[0]
const metadata = PublicKey.findProgramAddressSync(
  [new TextEncoder().encode('user_meta'), owner.toBytes()],
  program
)[0]
const farms = new PublicKey('FarmsPZpWu9i7Kky8tPN37rs2TpmMrAZrC7S7vJa91Hr')
const farm = new PublicKey('JAvnB9AKtgPsTEoKmn24Bq64UMoYcrtWtq42HHBdsPkh')
const farmUser = PublicKey.findProgramAddressSync(
  [new TextEncoder().encode('user'), farm.toBytes(), obligation.toBytes()],
  farms
)[0]
const mint = new PublicKey(SolanaMints.USDC)
const token = TOKEN_PROGRAM_ID
const ata = PublicKey.findProgramAddressSync(
  [owner.toBytes(), token.toBytes(), mint.toBytes()],
  ASSOCIATED_TOKEN_PROGRAM_ID
)[0]
const authority = new PublicKey('9DrvZvyWh1HuAoZxvYWMvkf2XCzryCpGgHqrMjyDWpmo')
const vault = new PublicKey('Bgq7trRgVMeq33yt235zM2onQ4bRDBsY5EWiTetF4qw6')
const fee = new PublicKey('BbDUrk1bVtSixgQsPLBJFZEF7mwGstnD5joA1WzYvYFX')
const collateral = new PublicKey('B8V6WVjPxW1UGwVDfxH2d2r8SyT4cqn7dQRK6XneVa7D')
const escrow = new PublicKey('3DzjXRfxRm6iejfyyMynR4tScddaanrePJ1NJU2XnPPL')
const scope = new PublicKey('3t4JZcueEzTbVP6kLxXrL3VpWx45jDer4eqysweBchNH')
const rentSysvar = SYSVAR_RENT_PUBKEY
const sysvar = SYSVAR_INSTRUCTIONS_PUBKEY

// Public mainnet reserve slices (header, liquidity, collateral and Scope).
const fixtures = {
  USDC: [
    'K/LMyhr3O38BAAAAAAAAADkkyxwAAAAAAT8AADFjJWtmeujUWFWpdVBTSSyASh5w0QBYGag6K+J2mxkNDS3hEv8htoceMUyW4ISLoVEX7IzvhDO1pZT/K4h5i35tN7hOAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADG+nrzvtutOj1l82qryXQxsbvkwtL24OR8pgIDRS9dYZ7I7dItbAQcg0jb3vukUq2juw6ypYHS3U6ki8hSL655nVi6caJ1x+lOK/9Zf6hbAaiZFR8UMOqvFykYFz7tXL4CDsTr2wwAAMNjw3U0MP3pSpMKUQwEAADTcQwz+vL+DwAAAAAAAAAALGMlawAAAAAGAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADR2ONNlfMWFQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACKhy1I2CcFP+X1RR0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABt324ddloZPZy+FGzut5rBy0he1fWzeROoz1hX7/AKkAAAAAAAAAAAAA',
    'AJZ/s7dYXrRDN2Vr0BYDu1V51UdwudQLHq5MDMOoDG3c4oviRdw/AAAhC59n49CXdTFZfEw4Dqg4RtAqQ6wXMttJkpEmwpww7wAA',
    'Ksu6x0k24lIiOvLiS41oAccMDjdaX+m0BvuaxZkTmyoN',
  ],
  SOL: [
    'K/LMyhr3O38BAAAAAAAAADkkyxwAAAAAAD8AADFjJWtmeujUWFWpdVBTSSyASh5w0QBYGag6K+J2mxkNDS3hEnfpbGtamjzJKMINHFtLE/NWFh0NdbeEouy5Rd68pomaAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGm4hX/quBhPtof2NGGMA12sQ53BrrO1WYoPAAAAAAAed+3UbWX4gjBzT0oRp5IViJAUh9cwa5QXiYw88h9sAXIirm5zkwpsVFaMQSd+TOnXPTwBptcqvuvWqxZ0W+Jdbh0LaBQjcBAHEgwf91YxSGARWpfP98AACNDaQkjLbgkgMAAAAAAAAA9WIlawAAAAAJAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABh1SrLh8C9EwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADCfDZB4OI/X58k2u0BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABt324ddloZPZy+FGzut5rBy0he1fWzeROoz1hX7/AKkAAAAAAAAAAAAA',
    'ABYGwH8gsbrGxHKGRCiq4JySBnfdAfDcVCvNsCVfCNa4EZtmrwDBBwBthVXfpzzMA/9YG4HpJbSlUfU2oMGKYFVVl2Uo/QUBHwAA',
    'Ksu6x0k24lIiOvLiS41oAccMDjdaX+m0BvuaxZkTmyoD',
  ],
} as const
const reserve = (asset: 'USDC' | 'SOL') => {
  const d = new Uint8Array(8624)
  const [head, collateral, scope] = fixtures[asset]
  d.set(fromBase64(head))
  d.set(fromBase64(collateral), 2559)
  d.set(fromBase64(scope), 5112)
  return accountInfo(1, d, program)
}
const position = (debt = false) => {
  const data = new Uint8Array(3344)
  data.set([168, 206, 141, 106, 88, 76, 172, 167])
  data.set(market.toBytes(), 32)
  data.set(owner.toBytes(), 64)
  data.set((debt ? sol : usdc).toBytes(), 96)
  if (debt) data.set(usdc.toBytes(), 1208)
  return accountInfo(1, data, program)
}
const meta = () => {
  const data = new Uint8Array(1032)
  data.set([157, 214, 220, 235, 98, 135, 171, 28])
  data.set(owner.toBytes(), 80)
  return accountInfo(1, data, program)
}
const tokens = accountInfo(
  1,
  encodeTokenAccount({
    owner: owner.toBase58(),
    mint: SolanaMints.USDC,
    amount: 2_000_000n,
  })
)
const build = (
  operation: KaminoIntent['operation'],
  asset = 'USDC',
  amount = '1'
) => buildKamino({ operation, asset, amount }, owner.toBase58())
const inspect = async (
  operation: KaminoIntent['operation'],
  asset = 'USDC'
) => {
  const [request] = await build(operation, asset)
  if (request?.kind !== 'solana.transaction')
    throw new Error('expected local transaction')
  const wire = fromBase64(request.transaction)
  expect(wire.length).toBeLessThanOrEqual(1232)
  const tx = VersionedTransaction.deserialize(wire)
  expect(tx.signatures).toEqual([new Uint8Array(64)])
  expect(tx.message.staticAccountKeys[0]).toEqual(owner)
  return TransactionMessage.decompile(tx.message).instructions
}
beforeEach(() => {
  rpc.getMultipleAccountsInfo.mockResolvedValue([
    null,
    null,
    tokens,
    reserve('USDC'),
    reserve('SOL'),
  ])
  rpc.getAccountInfo.mockResolvedValue(null)
  rpc.getLatestBlockhash.mockResolvedValue({ blockhash: FIXED_BLOCKHASH })
  rpc.getMinimumBalanceForRentExemption.mockImplementation(
    async (size: number) => (size + 128) * 6960
  )
})
it('builds first USDC supply with metadata, obligation and collateral farm initialization', async () => {
  const ops = (await inspect('supply')).filter((ix) =>
    ix.programId.equals(program)
  )
  expect(ops.map((ix) => ix.data[0])).toEqual([117, 251, 136, 2, 33, 216])
  expect(ops.at(-1)?.data.readBigUInt64LE(8)).toBe(1_000_000n)
  expect(ops.at(-1)?.keys[4]?.pubkey).toEqual(usdc)
  expect(ops.map((op) => op.keys.map((key) => key.pubkey))).toEqual([
    [owner, owner, metadata, program, rentSysvar, sys],
    [owner, owner, obligation, market, sys, sys, metadata, rentSysvar, sys],
    [
      owner,
      owner,
      obligation,
      authority,
      usdc,
      farm,
      farmUser,
      market,
      farms,
      rentSysvar,
      sys,
    ],
    [usdc, market, program, program, program, scope],
    [market, obligation],
    [
      owner,
      obligation,
      market,
      authority,
      usdc,
      mint,
      vault,
      collateral,
      escrow,
      ata,
      program,
      token,
      token,
      sysvar,
      farmUser,
      farm,
      farms,
    ],
  ])
})
it('wraps and closes only a new SOL ATA', async () => {
  rpc.getMultipleAccountsInfo.mockResolvedValue([
    null,
    null,
    null,
    reserve('USDC'),
    reserve('SOL'),
  ])
  const ops = await inspect('supply', 'SOL')
  expect(ops.at(-1)?.data[0]).toBe(9)
  expect(ops.at(-2)?.data.readBigUInt64LE(8)).toBe(1_000_000_000n)
  rpc.getMultipleAccountsInfo.mockResolvedValue([
    null,
    null,
    tokens,
    reserve('USDC'),
    reserve('SOL'),
  ])
  await expect(build('supply', 'SOL')).rejects.toThrow('wrapped SOL')
})
it.each([
  ['borrow', 161],
  ['repay', 116],
  ['withdraw', 235],
] as const)(
  'builds %s and refreshes the existing obligation',
  async (op, prefix) => {
    rpc.getMultipleAccountsInfo.mockResolvedValue([
      position(op !== 'withdraw'),
      meta(),
      tokens,
      reserve('USDC'),
      reserve('SOL'),
    ])
    const ops = await inspect(op)
    expect(ops.at(-2)?.data[0]).toBe(33)
    expect(ops.at(-1)?.data[0]).toBe(prefix)
    const accounts = {
      borrow: [
        owner,
        obligation,
        market,
        authority,
        usdc,
        mint,
        vault,
        fee,
        ata,
        program,
        token,
        sysvar,
        program,
        program,
        farms,
      ],
      repay: [
        owner,
        obligation,
        market,
        usdc,
        mint,
        vault,
        ata,
        token,
        sysvar,
        program,
        program,
        authority,
        farms,
      ],
      withdraw: [
        owner,
        obligation,
        market,
        authority,
        usdc,
        mint,
        escrow,
        collateral,
        vault,
        ata,
        program,
        token,
        token,
        sysvar,
        farmUser,
        farm,
        farms,
      ],
    }
    expect(ops.at(-1)?.keys.map((key) => key.pubkey)).toEqual(accounts[op])
    expect(ops.at(-2)?.keys.map((key) => key.pubkey)).toEqual(
      op === 'withdraw'
        ? [market, obligation, usdc]
        : [market, obligation, sol, usdc]
    )
    expect(
      ops
        .filter((ix) => ix.programId.equals(program) && ix.data[0] === 2)
        .map((ix) => ix.keys[0]?.pubkey)
    ).toEqual(op === 'withdraw' ? [usdc] : [sol, usdc])
    const raw = ops.at(-1)?.data.readBigUInt64LE(8)
    if (op === 'withdraw') {
      expect(raw).toBeGreaterThan(0n)
      expect(raw).toBeLessThan(1_000_000n)
    } else expect(raw).toBe(1_000_000n)
  }
)
it('rejects unsupported, invalid, ambiguous, and sentinel amounts', async () => {
  for (const amount of ['0', '-1', '1e3', '1.0000001', '18446744073709.551615'])
    await expect(build('supply', 'USDC', amount)).rejects.toThrow()
  await expect(build('supply', 'USDT')).rejects.toThrow()
  await expect(build('borrow')).rejects.toThrow('collateral')
  await expect(build('supply', 'USDC', '5')).rejects.toThrow('insufficient')
})
it.each([32, 64, 96, 128, 160, 192, 408, 2560, 2600, 5112])(
  'rejects altered reserve key at %i',
  async (offset) => {
    const bad = reserve('USDC')
    bad.data[offset] = (bad.data[offset] ?? 0) ^ 1
    rpc.getMultipleAccountsInfo.mockResolvedValue([
      null,
      null,
      tokens,
      bad,
      reserve('SOL'),
    ])
    await expect(build('supply')).rejects.toThrow()
  }
)
it('rejects foreign positions', async () => {
  const bad = position()
  bad.data.set(sol.toBytes(), 64)
  rpc.getMultipleAccountsInfo.mockResolvedValue([
    bad,
    meta(),
    tokens,
    reserve('USDC'),
    reserve('SOL'),
  ])
  await expect(build('withdraw')).rejects.toThrow()
})
it('binds local review details to the exact unsigned transaction', async () => {
  rpc.getMultipleAccountsInfo.mockResolvedValue([
    position(),
    meta(),
    tokens,
    reserve('USDC'),
    reserve('SOL'),
  ])
  const [request] = await build('withdraw')
  if (request?.kind !== 'solana.transaction')
    throw new Error('transaction expected')
  const rows = getKaminoDetails(request)
  expect(rows).toContainEqual({ label: 'Market', value: 'Kamino Main Market' })
  expect(rows).toContainEqual({ label: 'Target withdrawal', value: '1 USDC' })
  const instructions = TransactionMessage.decompile(
    VersionedTransaction.deserialize(fromBase64(request.transaction)).message
  ).instructions
  const raw = instructions.at(-1)?.data.readBigUInt64LE(8)
  expect(rows).toContainEqual({
    label: 'Redeem',
    value: Number(raw) / 1_000_000 + ' cUSDC',
  })
  expect(getKaminoDetails({ ...request })).toBeUndefined()
  request.transaction += 'A'
  expect(getKaminoDetails(request)).toBeUndefined()
})
it('warns about interest and liquidation in a borrow review', async () => {
  rpc.getMultipleAccountsInfo.mockResolvedValue([
    position(),
    meta(),
    null,
    reserve('USDC'),
    reserve('SOL'),
  ])
  const [request] = await build('borrow', 'SOL')
  if (!request) throw new Error('transaction expected')
  expect(getKaminoDetails(request)).toContainEqual({
    label: 'Liquidation risk',
    value: expect.stringMatching(/interest.*liquidated/),
  })
})
it('rejects missing and malformed Kamino state', async () => {
  rpc.getMultipleAccountsInfo.mockResolvedValueOnce([])
  await expect(build('supply')).rejects.toThrow('snapshot')
  rpc.getMultipleAccountsInfo.mockResolvedValueOnce([
    position(),
    null,
    tokens,
    reserve('USDC'),
    reserve('SOL'),
  ])
  await expect(build('supply')).rejects.toThrow('metadata')
  rpc.getAccountInfo.mockResolvedValueOnce(accountInfo(1))
  await expect(build('supply')).rejects.toThrow('farm owner')
  await expect(build('withdraw')).rejects.toThrow('No matching')
  await expect(build('repay')).rejects.toThrow('No matching')
})
it('rejects a forged cToken exchange rate', async () => {
  const bad = reserve('USDC')
  bad.data.fill(255, 2592, 2600)
  rpc.getMultipleAccountsInfo.mockResolvedValue([
    position(),
    meta(),
    tokens,
    bad,
    reserve('SOL'),
  ])
  await expect(build('withdraw')).rejects.toThrow('exchange rate')
})

const review = (
  sol: bigint,
  usdc: bigint
): Pick<Review, 'status' | 'warnings' | 'effects' | 'fee'> => ({
  status: 'ok',
  warnings: [],
  fee: { ...TokenDictionary.solana.SOL, raw: 5000n },
  effects: [
    { type: 'balance', token: TokenDictionary.solana.SOL, delta: sol },
    { type: 'balance', token: TokenDictionary.solana.USDC, delta: usdc },
  ],
})
it('matches only the original transaction and quoted permanent rent', async () => {
  const [request] = await build('supply')
  if (request?.kind !== 'solana.transaction')
    throw new Error('transaction expected')
  const costs = -BigInt((1032 + 3344 + 920 + 3 * 128) * 6960)
  expect(acceptsKaminoReview(request, review(costs, -1_000_000n))).toBe(true)
  expect(acceptsKaminoReview({ ...request }, review(costs, -1_000_000n))).toBe(
    false
  )
  expect(acceptsKaminoReview(request, review(costs - 1n, -1_000_000n))).toBe(
    false
  )
  expect(acceptsKaminoReview(request, review(costs, -1_000_001n))).toBe(false)
  expect(
    acceptsKaminoReview(request, {
      ...review(costs, -1_000_000n),
      status: 'undetermined',
    })
  ).toBe(false)
  request.transaction += 'A'
  expect(acceptsKaminoReview(request, review(costs, -1_000_000n))).toBe(false)
})
it.each([
  ['borrow', 1_000_000n, 999_999n],
  ['repay', -999_999n, -1_000_001n],
  ['withdraw', 1_000_001n, 1_100_000n],
] as const)(
  'checks the %s simulation against the original amount',
  async (operation, ok, bad) => {
    rpc.getMultipleAccountsInfo.mockResolvedValue([
      position(operation !== 'withdraw'),
      meta(),
      tokens,
      reserve('USDC'),
      reserve('SOL'),
    ])
    const [request] = await build(operation)
    if (!request) throw new Error('transaction expected')
    const rent = operation === 'withdraw' ? -BigInt((920 + 128) * 6960) : 0n
    expect(acceptsKaminoReview(request, review(rent, ok))).toBe(true)
    expect(acceptsKaminoReview(request, review(rent, bad))).toBe(false)
    expect(acceptsKaminoReview(request, review(rent - 1n, ok))).toBe(false)
  }
)
it('rejects excessive rent and any unexpected token flows on SOL deposits', async () => {
  rpc.getMultipleAccountsInfo.mockResolvedValue([
    null,
    null,
    null,
    reserve('USDC'),
    reserve('SOL'),
  ])
  rpc.getMinimumBalanceForRentExemption.mockResolvedValueOnce(500_000_000)
  await expect(build('supply', 'SOL')).rejects.toThrow('rent')
  const [request] = await build('supply', 'SOL')
  if (!request) throw new Error('transaction expected')
  const costs = -BigInt((1032 + 3344 + 920 + 3 * 128) * 6960) - 1_000_000_000n
  expect(acceptsKaminoReview(request, review(costs, 0n))).toBe(true)
  expect(acceptsKaminoReview(request, review(costs, -1n))).toBe(false)
})
