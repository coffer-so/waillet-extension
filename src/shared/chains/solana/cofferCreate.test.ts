import type * as Sdk from '@coffer_so/sdk'
import {
  PublicKey,
  SystemInstruction,
  SYSVAR_CLOCK_PUBKEY,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'

import { SolanaMints } from '@/shared/constants/tokens'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import {
  buildCofferCreate,
  COFFER_CREATE_CONFIG,
  COFFER_CREATE_TREASURY,
  expectedInitData,
  expectedSeedData,
  getCofferCreateDetails,
  planCofferCreate,
} from './cofferCreate'
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  COFFER_POOL_PROGRAM_ID,
  COMPUTE_BUDGET_PROGRAM_ID,
  SYSTEM_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
} from './constants'
import { fromBase64 } from './encoding'
import {
  accountInfo,
  createMockConnection,
  encodeMint,
  encodeTokenAccount,
  FIXED_BLOCKHASH,
} from './testFixtures'
import { findAssociatedTokenAddress } from './transfer'

type Built = Awaited<ReturnType<typeof Sdk.buildAtomicDeploy>>
const state = vi.hoisted(() => ({
  rpc: null as unknown,
  tamper: null as null | ((built: Built) => Built),
}))

vi.mock('./rpc', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  getConnection: () => state.rpc,
}))

// The real SDK builder runs; tests may tamper with its output afterwards.
vi.mock('@coffer_so/sdk', async (original) => {
  const sdk = await original<typeof Sdk>()
  return {
    ...sdk,
    buildAtomicDeploy: async (
      ...args: Parameters<typeof sdk.buildAtomicDeploy>
    ) => {
      const built = await sdk.buildAtomicDeploy(...args)
      return state.tamper ? state.tamper(built) : built
    },
  }
})

const owner = TEST_ADDRESSES.solana
const user = new PublicKey(owner)
const SOL = new PublicKey(SolanaMints.wSOL)
const USDC = new PublicKey(SolanaMints.USDC)
const usdcAta = findAssociatedTokenAddress(user, USDC, TOKEN_PROGRAM_ID)
const wsolAta = findAssociatedTokenAddress(user, SOL, TOKEN_PROGRAM_ID)

const configData = () => {
  const data = new Uint8Array(202)
  data.set(Buffer.from('041df30a8e40e876', 'hex'), 0)
  data.set(COFFER_CREATE_TREASURY.toBytes(), 8)
  return data
}

const setup = (
  o: {
    lamports?: number
    usdc?: bigint
    config?: ReturnType<typeof accountInfo> | null
  } = {}
) => {
  const clock = new Uint8Array(40)
  new DataView(clock.buffer).setBigUint64(16, 900n, true)
  const accounts = new Map<string, ReturnType<typeof accountInfo> | null>([
    [
      user.toBase58(),
      accountInfo(o.lamports ?? 5e9, undefined, SYSTEM_PROGRAM_ID),
    ],
    [
      usdcAta.toBase58(),
      accountInfo(
        2_039_280,
        encodeTokenAccount({
          mint: USDC.toBase58(),
          owner,
          amount: o.usdc ?? 1_000_000_000n,
        })
      ),
    ],
    [
      COFFER_CREATE_CONFIG.toBase58(),
      o.config === undefined
        ? accountInfo(1_676_400, configData(), COFFER_POOL_PROGRAM_ID)
        : o.config,
    ],
    [SOL.toBase58(), accountInfo(1e6, encodeMint(9))],
    [USDC.toBase58(), accountInfo(1e6, encodeMint(6))],
    [
      SYSVAR_CLOCK_PUBKEY.toBase58(),
      accountInfo(
        1e6,
        clock,
        new PublicKey('Sysvar1111111111111111111111111111111111111')
      ),
    ],
  ])
  const { mock, connection } = createMockConnection({
    getMultipleAccountsInfo: vi.fn(async (keys: PublicKey[]) =>
      keys.map((k) => {
        const info = accounts.get(k.toBase58())
        return info ? { ...info, data: Buffer.from(info.data) } : null
      })
    ),
    getLatestBlockhash: vi.fn().mockResolvedValue({
      blockhash: FIXED_BLOCKHASH,
      lastValidBlockHeight: 500,
    }),
    getBlockHeight: vi.fn().mockResolvedValue(350),
    getSlot: vi.fn().mockResolvedValue(1000),
  })
  state.rpc = connection
  return mock
}

const must = <T>(v: T | undefined): T => {
  if (v === undefined) throw new Error('missing')
  return v
}

const decode = (b64: string) => {
  const tx = VersionedTransaction.deserialize(fromBase64(b64))
  return { tx, msg: TransactionMessage.decompile(tx.message) }
}
const transactionOf = (
  r: Awaited<ReturnType<typeof buildCofferCreate>>[number]
) => (r.kind === 'solana.transaction' ? r.transaction : '')

beforeEach(() => {
  state.tamper = null
})

describe('planCofferCreate', () => {
  it('derives a CF=1x 50/50 plan from the two amounts only', () => {
    const plan = planCofferCreate({ sol: '2', usdc: '300' })
    expect(plan.seed).toEqual([2_000_000_000n, 300_000_000n])
    expect(plan.virtual).toEqual([2_000_000_001n, 300_000_001n])
    expect(plan.price).toBe('150')
  })

  it.each([
    [{ sol: '2', usdc: '300', mint: 'x' }, 'only sol and usdc'],
    [{ sol: '2', usdc: '300', instructions: [] }, 'only sol and usdc'],
    [{ sol: '2' }, 'only sol and usdc'],
    [{ sol: '-1', usdc: '300' }, 'invalid SOL'],
    [{ sol: '1e3', usdc: '300' }, 'invalid SOL'],
    [{ sol: '1.0000000001', usdc: '300' }, 'invalid SOL'],
    [{ sol: '0.5', usdc: '300' }, 'minimum is 1 SOL'],
    [{ sol: '2', usdc: '0.5' }, 'minimum is 1 USDC'],
    [{ sol: '200000', usdc: '300' }, 'SOL amount too large'],
    [{ sol: '10', usdc: '1' }, 'initial price'],
    [{ sol: '1', usdc: '200000' }, 'initial price'],
    [{ sol: 2, usdc: '300' }, 'invalid SOL'],
  ])('rejects %j', (intent, message) => {
    expect(() =>
      planCofferCreate(intent as unknown as { sol: string; usdc: string })
    ).toThrow(message)
  })
})

describe('buildCofferCreate', () => {
  it('builds wrap + pinned atomic deploy for the owner only', async () => {
    setup()
    const requests = await buildCofferCreate({ sol: '2', usdc: '300' }, owner)
    expect(requests.length).toBeGreaterThanOrEqual(2)
    expect(
      requests.every((r) => r.kind === 'solana.transaction' && r.submit)
    ).toBe(true)

    // 1: wrap exactly 2 SOL into the owner's wSOL ATA.
    const wrap = decode(transactionOf(must(requests[0])))
    expect(wrap.tx.message.header.numRequiredSignatures).toBe(1)
    const [ata, transfer, sync] = wrap.msg.instructions.map(must)
    expect(wrap.msg.instructions).toHaveLength(3)
    expect(must(ata).programId.equals(ASSOCIATED_TOKEN_PROGRAM_ID)).toBe(true)
    expect(must(must(ata).keys[1]).pubkey.equals(wsolAta)).toBe(true)
    expect([...must(ata).data]).toEqual([1])
    const t = SystemInstruction.decodeTransfer(must(transfer))
    expect(t.fromPubkey.equals(user)).toBe(true)
    expect(t.toPubkey.equals(wsolAta)).toBe(true)
    expect(t.lamports).toBe(2_000_000_000n)
    expect(must(sync).programId.equals(TOKEN_PROGRAM_ID)).toBe(true)
    expect([...must(sync).data]).toEqual([17])

    // 2..: only pinned programs, single signer, no lookup tables.
    const deploy = requests.slice(1).map((r) => decode(transactionOf(r)))
    const allowed = [
      COMPUTE_BUDGET_PROGRAM_ID,
      ASSOCIATED_TOKEN_PROGRAM_ID,
      COFFER_POOL_PROGRAM_ID,
    ]
    const ixs = deploy.flatMap((d) => {
      expect(d.tx.message.header.numRequiredSignatures).toBe(1)
      expect(must(d.tx.message.staticAccountKeys[0]).equals(user)).toBe(true)
      expect(d.tx.message.addressTableLookups).toHaveLength(0)
      return d.msg.instructions
    })
    ixs.forEach((ix) =>
      expect(allowed.some((p) => p.equals(ix.programId))).toBe(true)
    )
    const coffer = ixs.filter((ix) =>
      ix.programId.equals(COFFER_POOL_PROGRAM_ID)
    )
    expect(coffer).toHaveLength(2)
    const [init, seed] = coffer.map(must)
    expect(must(must(init).keys[0]).pubkey.equals(COFFER_CREATE_CONFIG)).toBe(
      true
    )
    expect(must(must(init).keys[4]).pubkey.equals(TOKEN_2022_PROGRAM_ID)).toBe(
      true
    )
    const poolId = must(init).data.readBigUInt64LE(8 + 20 + 20 + 4)
    expect(
      must(init).data.equals(
        expectedInitData([2_000_000_001n, 300_000_001n], poolId)
      )
    ).toBe(true)
    expect(
      must(seed).data.equals(expectedSeedData([2_000_000_000n, 300_000_000n]))
    ).toBe(true)
    expect(must(must(seed).keys[3]).pubkey.equals(user)).toBe(true)
    expect(must(must(seed).keys[3]).isSigner).toBe(true)

    const rows = getCofferCreateDetails(requests.at(-1)!)
    expect(rows).toEqual(
      expect.arrayContaining([
        { label: 'Initial price', value: '1 SOL = 150 USDC' },
        { label: 'Swap fee', value: '0.30%' },
        { label: 'Pool admin', value: owner },
      ])
    )
    // A JSON copy loses the local summary.
    expect(
      getCofferCreateDetails({ ...JSON.parse(JSON.stringify(requests[1])) })
    ).toBeUndefined()
  })

  it('uses a fresh random pool id each time', async () => {
    setup()
    const a = await buildCofferCreate({ sol: '2', usdc: '300' }, owner)
    const b = await buildCofferCreate({ sol: '2', usdc: '300' }, owner)
    const pool = (r: typeof a) =>
      getCofferCreateDetails(r.at(-1)!)?.find((x) => x.label === 'Pool')?.value
    expect(pool(a)).not.toBe(pool(b))
  })

  it('rejects an invalid owner', async () => {
    setup()
    await expect(
      buildCofferCreate({ sol: '2', usdc: '300' }, 'nope')
    ).rejects.toThrow('invalid owner')
    // Off-curve (PDA) owners cannot sign.
    await expect(
      buildCofferCreate(
        { sol: '2', usdc: '300' },
        COFFER_CREATE_TREASURY.toBase58()
      )
    ).rejects.toThrow('invalid owner')
  })

  it('requires SOL incl. rent reserve and USDC balance', async () => {
    setup({ lamports: 2_040_000_000 })
    await expect(
      buildCofferCreate({ sol: '2', usdc: '300' }, owner)
    ).rejects.toThrow('incl. rent')
    setup({ usdc: 299_999_999n })
    await expect(
      buildCofferCreate({ sol: '2', usdc: '300' }, owner)
    ).rejects.toThrow('insufficient USDC')
  })

  it('refuses a config with another owner or admin', async () => {
    setup({ config: null })
    await expect(
      buildCofferCreate({ sol: '2', usdc: '300' }, owner)
    ).rejects.toThrow('pinned pool config')
    setup({ config: accountInfo(1, configData(), TOKEN_PROGRAM_ID) })
    await expect(
      buildCofferCreate({ sol: '2', usdc: '300' }, owner)
    ).rejects.toThrow('pinned pool config')
    const data = configData()
    data.set(user.toBytes(), 8)
    setup({ config: accountInfo(1, data, COFFER_POOL_PROGRAM_ID) })
    await expect(
      buildCofferCreate({ sol: '2', usdc: '300' }, owner)
    ).rejects.toThrow('pinned pool config')
  })

  const retamper =
    (
      edit: (
        ixs: ReturnType<typeof TransactionMessage.decompile>['instructions']
      ) => void
    ) =>
    (built: Built): Built => {
      const transactions = built.transactions.map((tx) => {
        const msg = TransactionMessage.decompile(tx.message)
        edit(msg.instructions)
        return new VersionedTransaction(msg.compileToV0Message())
      })
      return { ...built, transactions }
    }

  it.each([
    ['an extra transfer', retamper((ixs) => ixs.push(systemTransfer()))],
    [
      'a changed swap fee',
      retamper((ixs) => {
        const init = ixs.find((ix) =>
          ix.programId.equals(COFFER_POOL_PROGRAM_ID)
        )!
        init.data = Buffer.from(init.data)
        init.data[8 + 20 + 20] = (init.data[8 + 20 + 20] ?? 0) ^ 1
      }),
    ],
    [
      'a different seed recipient',
      retamper((ixs) => {
        const seed = ixs
          .filter((ix) => ix.programId.equals(COFFER_POOL_PROGRAM_ID))
          .at(-1)!
        seed.keys[6] = { ...must(seed.keys[6]), pubkey: user }
      }),
    ],
    [
      'a vault ATA for a foreign owner',
      retamper((ixs) => {
        const ata = ixs.find((ix) =>
          ix.programId.equals(ASSOCIATED_TOKEN_PROGRAM_ID)
        )!
        ata.keys[2] = { ...must(ata.keys[2]), pubkey: COFFER_CREATE_TREASURY }
      }),
    ],
    [
      'an alternative layout',
      (built: Built): Built => ({ ...built, layout: 'alt-1' }),
    ],
  ])('rejects SDK output with %s', async (_, tamper) => {
    setup()
    state.tamper = tamper
    await expect(
      buildCofferCreate({ sol: '2', usdc: '300' }, owner)
    ).rejects.toThrow('Coffer pool creation')
  })
})

const systemTransfer = () =>
  new TransactionInstruction({
    programId: SYSTEM_PROGRAM_ID,
    keys: [
      { pubkey: user, isSigner: true, isWritable: true },
      { pubkey: COFFER_CREATE_TREASURY, isSigner: false, isWritable: true },
    ],
    data: Buffer.from([2, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]),
  })
