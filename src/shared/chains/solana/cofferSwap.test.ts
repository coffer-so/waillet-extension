import {
  buildSwapTx,
  decodeMintAccount,
  MAINNET_V51_FACTORY_PROGRAMS,
} from '@coffer_so/sdk'
import type * as Sdk from '@coffer_so/sdk'
import {
  AddressLookupTableAccount,
  PublicKey,
  SystemInstruction,
  type TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'

import { ChainDictionary } from '@/shared/config/chains'
import { Env } from '@/shared/config/env'
import { SolanaMints } from '@/shared/constants/tokens'
import type { ActionIntent } from '@/shared/types/review'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import {
  buildCofferSwap,
  getCofferSwapDetails,
  InvalidAmountError,
  NoRouteError,
  UnknownTokenError,
} from './cofferSwap'
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  COFFER_POOL_PROGRAM_ID,
  COMPUTE_BUDGET_PROGRAM_ID,
  KNOWN_PROGRAM_IDS,
  SYSTEM_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
} from './constants'
import { fromBase64 } from './encoding'
import {
  createMockConnection,
  FIXED_BLOCKHASH,
  fixtureAddress,
} from './testFixtures'

type SwapIntent = Extract<ActionIntent, { family: 'coffer'; op: 'swap' }>

const mintData = Buffer.alloc(82)
mintData[45] = 1
const SdkAmount = decodeMintAccount(mintData).supply.constructor as new (
  amount: number
) => Sdk.SwapQuote['amountOut']

const sdk = vi.hoisted(() => ({
  steps: [] as string[],
  backendParams: [] as unknown[],
  poolParams: [] as unknown[],
  backend: { getPoolsByTokenPair: vi.fn() },
  pool: {
    sync: vi.fn(),
    quoteSwap: vi.fn(),
    resolveSwapExtraAccounts: vi.fn(),
    buildSwapTx: vi.fn(),
  },
  getConfig: vi.fn(),
  connection: null as unknown,
}))

vi.mock('@coffer_so/sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof Sdk>()
  sdk.getConfig.mockImplementation(actual.getConfig)
  return {
    ...actual,
    getConfig: sdk.getConfig,
    CofferBackendClient: class {
      constructor(params: unknown) {
        sdk.backendParams.push(params)
        return sdk.backend
      }
    },
    CofferPoolClient: class {
      constructor(params: unknown) {
        sdk.poolParams.push(params)
        return sdk.pool
      }
    },
  }
})

vi.mock('./rpc', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getConnection: () => sdk.connection,
}))

const owner = new PublicKey(TEST_ADDRESSES.solana)
const cofferProgram = MAINNET_V51_FACTORY_PROGRAMS.cofferPool.toBase58()
const shallowPool = fixtureAddress(31)
const deepPool = fixtureAddress(32)
const foreignPool = fixtureAddress(33)
const usdcOnlyPool = fixtureAddress(34)
const lookupTable = new PublicKey(fixtureAddress(35))
const usdc = new PublicKey(SolanaMints.USDC)
const wsol = new PublicKey(SolanaMints.wSOL)

const ata = (mint: PublicKey, wallet = owner) =>
  PublicKey.findProgramAddressSync(
    [wallet.toBuffer(), TOKEN_PROGRAM_ID.toBuffer(), mint.toBuffer()],
    ASSOCIATED_TOKEN_PROGRAM_ID
  )[0]
const usdcVault = ata(usdc, new PublicKey(deepPool))
const solVault = ata(wsol, new PublicKey(deepPool))

const backendPool = (
  poolAddress: string,
  tvlUsd: number,
  mints: string[],
  programId: string = cofferProgram
) => ({
  poolAddress,
  programId,
  tvlUsd,
  poolEnabled: true,
  swapsEnabled: true,
  tokens: mints.map((mintAddress) => ({ mintAddress })),
})

const poolInfo = (lookup: PublicKey) => ({
  address: new PublicKey(deepPool),
  poolEnabled: true,
  swapsEnabled: true,
  layoutVersion: 1,
  tokenCount: 2,
  tokens: [
    {
      index: 0,
      isActive: true,
      mint: usdc,
      tokenProgram: TOKEN_PROGRAM_ID,
      decimals: 6,
      vault: usdcVault,
    },
    {
      index: 1,
      isActive: true,
      mint: wsol,
      tokenProgram: TOKEN_PROGRAM_ID,
      decimals: 9,
      vault: solVault,
    },
  ],
  lookupTable: lookup,
  hook: null,
  lpTotalSupply: new SdkAmount(1),
})

const quote = {
  amountIn: new SdkAmount(100_000_000),
  amountOut: new SdkAmount(15_000_100),
  amountOutReceived: new SdkAmount(15_000_000),
  minAmountOut: new SdkAmount(14_925_000),
  feeSource: 'pool',
  tokenInIndex: 1,
  tokenOutIndex: 0,
}

const install = (options: { lookup?: PublicKey; pools?: unknown[] } = {}) => {
  const { lookup = lookupTable, pools } = options
  sdk.steps.length = 0
  sdk.backend.getPoolsByTokenPair.mockResolvedValue({
    ok: true,
    data: pools ?? [
      backendPool(shallowPool, 1_000, [SolanaMints.USDC, SolanaMints.wSOL]),
      backendPool(deepPool, 50_000, [SolanaMints.wSOL, SolanaMints.USDC]),
      backendPool(
        foreignPool,
        900_000,
        [SolanaMints.USDC, SolanaMints.wSOL],
        fixtureAddress(9)
      ),
      backendPool(usdcOnlyPool, 800_000, [SolanaMints.USDC]),
    ],
  })
  sdk.pool.sync.mockImplementation(async () => {
    sdk.steps.push('sync')
    return { ok: true, data: poolInfo(lookup) }
  })
  sdk.pool.quoteSwap.mockImplementation(
    (tokenInIndex, tokenOutIndex, amountIn) => {
      sdk.steps.push('quoteSwap')
      return {
        ok: true,
        data: { ...quote, tokenInIndex, tokenOutIndex, amountIn },
      }
    }
  )
  sdk.pool.resolveSwapExtraAccounts.mockImplementation(async () => {
    sdk.steps.push('resolveSwapExtraAccounts')
    return { ok: true, data: [] }
  })
  sdk.pool.buildSwapTx.mockImplementation((args) => {
    sdk.steps.push('buildSwapTx')
    return {
      ok: true,
      data: buildSwapTx(
        sdk.getConfig.mock.results[0]?.value,
        poolInfo(lookup) as unknown as Sdk.PoolInfo,
        args
      ),
    }
  })
  const alt = new AddressLookupTableAccount({
    key: lookupTable,
    state: {
      deactivationSlot: 2n ** 64n - 1n,
      lastExtendedSlot: 0,
      lastExtendedSlotStartIndex: 0,
      addresses: [new PublicKey(deepPool), usdcVault, solVault],
    },
  })
  const { mock, connection } = createMockConnection({
    getMinimumBalanceForRentExemption: vi.fn().mockResolvedValue(2039280),
    getLatestBlockhash: vi.fn().mockResolvedValue({
      blockhash: FIXED_BLOCKHASH,
      lastValidBlockHeight: 500,
    }),
    getAddressLookupTable: vi
      .fn()
      .mockResolvedValue({ context: { slot: 1 }, value: alt }),
  })
  sdk.connection = connection
  return { mock, alt }
}

const intent = (overrides: Partial<SwapIntent> = {}): SwapIntent => ({
  family: 'coffer',
  op: 'swap',
  amount: '0.1',
  tokenIn: 'SOL',
  tokenOut: 'USDC',
  slippageBps: 50,
  ...overrides,
})

const decode = (base64: string, alt?: AddressLookupTableAccount) => {
  const transaction = VersionedTransaction.deserialize(fromBase64(base64))
  const message = TransactionMessage.decompile(transaction.message, {
    addressLookupTableAccounts: alt ? [alt] : [],
  })
  return { transaction, message }
}

const programsOf = (instructions: TransactionInstruction[]) =>
  instructions.map((instruction) => instruction.programId.toBase58())

beforeEach(() => {
  sdk.backendParams.length = 0
  sdk.poolParams.length = 0
  vi.clearAllMocks()
})

describe('buildCofferSwap', () => {
  it('swaps 0.1 SOL to USDC through the deepest Coffer pool', async () => {
    const { mock, alt } = install()

    const requests = await buildCofferSwap(intent(), owner.toBase58())

    expect(sdk.backend.getPoolsByTokenPair).toHaveBeenCalledWith(
      SolanaMints.wSOL,
      SolanaMints.USDC
    )
    expect(sdk.poolParams).toEqual([
      expect.objectContaining({ poolAddress: new PublicKey(deepPool) }),
    ])
    expect(sdk.steps).toEqual([
      'sync',
      'quoteSwap',
      'resolveSwapExtraAccounts',
      'buildSwapTx',
    ])
    expect(sdk.pool.quoteSwap).toHaveBeenCalledWith(
      1,
      0,
      new SdkAmount(100_000_000),
      {
        slippageHundredthsBps: 5_000,
      }
    )
    const [resolveParams] = sdk.pool.resolveSwapExtraAccounts.mock.calls[0]!
    expect(resolveParams.user.equals(owner)).toBe(true)
    expect(resolveParams).toMatchObject({ tokenInIndex: 1, tokenOutIndex: 0 })
    expect(resolveParams.amountIn.toString()).toBe('100000000')
    expect(resolveParams.amountOut).toBe(quote.amountOut)
    const [buildParams] = sdk.pool.buildSwapTx.mock.calls[0]!
    expect(buildParams).toMatchObject({
      tokenInIndex: 1,
      tokenOutIndex: 0,
      slippageHundredthsBps: 5_000,
      extraAccounts: [],
    })
    expect(buildParams.amountIn).toBeInstanceOf(SdkAmount)
    expect(buildParams.amountIn.toString()).toBe('100000000')
    expect(buildParams.minAmountOut).toBeInstanceOf(SdkAmount)
    expect(buildParams.minAmountOut.toString()).toBe('14925000')

    expect(requests).toHaveLength(1)
    const [request] = requests
    expect(request).toMatchObject({
      kind: 'solana.transaction',
      source: { type: 'agent', chatSession: '' },
      submit: true,
    })
    if (request?.kind !== 'solana.transaction') throw new Error('kind')

    const { transaction, message } = decode(request.transaction, alt)
    expect(transaction.version).toBe(0)
    expect(transaction.message.staticAccountKeys[0]?.equals(owner)).toBe(true)
    expect(transaction.message.recentBlockhash).toBe(FIXED_BLOCKHASH)
    expect(transaction.message.addressTableLookups).toHaveLength(1)
    expect(
      transaction.message.addressTableLookups[0]?.accountKey.equals(lookupTable)
    ).toBe(true)
    expect(mock.getLatestBlockhash).toHaveBeenCalledWith('confirmed')
    expect(mock.getAddressLookupTable).toHaveBeenCalledWith(lookupTable)

    const instructions = message.instructions
    expect(programsOf(instructions)).toEqual([
      COMPUTE_BUDGET_PROGRAM_ID.toBase58(),
      SYSTEM_PROGRAM_ID.toBase58(),
      TOKEN_PROGRAM_ID.toBase58(),
      ASSOCIATED_TOKEN_PROGRAM_ID.toBase58(),
      COFFER_POOL_PROGRAM_ID.toBase58(),
      TOKEN_PROGRAM_ID.toBase58(),
    ])
    expect(
      programsOf(instructions).every((id) => KNOWN_PROGRAM_IDS.has(id))
    ).toBe(true)

    const [, createWsol, init, createUsdc, swap, close] = instructions
    const created = SystemInstruction.decodeCreateWithSeed(createWsol!)
    expect(created).toMatchObject({
      fromPubkey: owner,
      basePubkey: owner,
      programId: TOKEN_PROGRAM_ID,
      space: 165,
      lamports: 102_039_280,
    })
    expect(created.newAccountPubkey.equals(ata(wsol))).toBe(false)
    expect(created.newAccountPubkey).toEqual(
      await PublicKey.createWithSeed(owner, created.seed, TOKEN_PROGRAM_ID)
    )
    expect(init?.data).toEqual(
      Buffer.concat([Buffer.from([18]), owner.toBuffer()])
    )
    expect(init?.keys[0]?.pubkey.equals(created.newAccountPubkey)).toBe(true)
    expect(swap?.keys[3]?.pubkey.equals(created.newAccountPubkey)).toBe(true)
    expect(swap?.data.readBigUInt64LE(16)).toBe(14_925_000n)
    expect(createUsdc?.keys[1]?.pubkey.equals(ata(usdc))).toBe(true)
    expect(close?.data).toEqual(Buffer.from([9]))
    expect(close?.keys.map(({ pubkey }) => pubkey.toBase58())).toEqual([
      created.newAccountPubkey.toBase58(),
      owner.toBase58(),
      owner.toBase58(),
    ])
    expect(getCofferSwapDetails({ ...request })).toEqual([
      { label: 'Coffer pool', value: deepPool },
      { label: 'You pay', value: '0.1 SOL' },
      { label: 'Expected', value: '15 USDC' },
      { label: 'Minimum', value: '14.925 USDC' },
    ])
    expect(
      getCofferSwapDetails({ ...request, transaction: 'changed' })
    ).toBeUndefined()
  })

  it('configures the SDK for the v5.1 mainnet factory', async () => {
    install()

    await buildCofferSwap(intent(), owner.toBase58())

    expect(sdk.getConfig).toHaveBeenCalledWith('mainnet', {
      programs: MAINNET_V51_FACTORY_PROGRAMS,
      rpcEndpoints: [ChainDictionary.solana.rpcUrl],
      backendEndpoint: Env.cofferApiUrl,
    })
    const config = sdk.getConfig.mock.results[0]?.value
    expect(sdk.backendParams).toEqual([{ apiEndpoint: Env.cofferApiUrl }])
    expect(sdk.poolParams).toEqual([
      { config, poolAddress: new PublicKey(deepPool) },
    ])
  })

  it('unwraps the wSOL account after a swap into SOL', async () => {
    install({ lookup: PublicKey.default })

    const [request] = await buildCofferSwap(
      intent({ amount: '2.5', tokenIn: 'USDC', tokenOut: 'SOL' }),
      owner.toBase58()
    )
    if (request?.kind !== 'solana.transaction') throw new Error('kind')

    expect(sdk.pool.quoteSwap).toHaveBeenCalledWith(
      0,
      1,
      new SdkAmount(2_500_000),
      {
        slippageHundredthsBps: 5_000,
      }
    )
    const { transaction, message } = decode(request.transaction)
    expect(transaction.message.addressTableLookups).toHaveLength(0)
    expect(programsOf(message.instructions)).toEqual([
      COMPUTE_BUDGET_PROGRAM_ID.toBase58(),
      SYSTEM_PROGRAM_ID.toBase58(),
      TOKEN_PROGRAM_ID.toBase58(),
      COFFER_POOL_PROGRAM_ID.toBase58(),
      TOKEN_PROGRAM_ID.toBase58(),
    ])
    const [, createWsol, , swap, close] = message.instructions
    const created = SystemInstruction.decodeCreateWithSeed(createWsol!)
    expect(created.lamports).toBe(2_039_280)
    expect(created.newAccountPubkey.equals(ata(wsol))).toBe(false)
    expect(swap?.keys[4]?.pubkey).toEqual(created.newAccountPubkey)
    expect(close?.keys[0]?.pubkey).toEqual(created.newAccountPubkey)
  })

  it('throws UnknownTokenError for an unknown symbol', async () => {
    install()

    await expect(
      buildCofferSwap(intent({ tokenOut: 'BONK' }), owner.toBase58())
    ).rejects.toBeInstanceOf(UnknownTokenError)
    expect(sdk.backend.getPoolsByTokenPair).not.toHaveBeenCalled()
  })

  it('uses the existing WSOL account without closing it for explicit WSOL', async () => {
    install({ lookup: PublicKey.default })
    const [request] = await buildCofferSwap(
      intent({ tokenIn: 'WSOL' }),
      owner.toBase58()
    )
    if (request?.kind !== 'solana.transaction') throw new Error('kind')
    const { message } = decode(request.transaction)
    expect(programsOf(message.instructions)).toEqual([
      COMPUTE_BUDGET_PROGRAM_ID.toBase58(),
      ASSOCIATED_TOKEN_PROGRAM_ID.toBase58(),
      COFFER_POOL_PROGRAM_ID.toBase58(),
    ])
    expect(message.instructions.at(-1)?.keys[3]?.pubkey).toEqual(ata(wsol))
  })

  it('refuses hooked and disabled pools, untrusted token accounts and extra metas', async () => {
    install()
    const active = poolInfo(lookupTable)
    for (const overrides of [
      { hook: { active: true } },
      { swapsEnabled: false },
      { layoutVersion: 0 },
      { address: new PublicKey(foreignPool) },
      {
        tokens: active.tokens.map((t) => ({
          ...t,
          transferHookProgram: owner,
        })),
      },
      { tokens: active.tokens.map((t) => ({ ...t, vault: owner })) },
    ]) {
      sdk.pool.sync.mockResolvedValueOnce({
        ok: true,
        data: { ...active, ...overrides },
      })
      await expect(
        buildCofferSwap(intent(), owner.toBase58())
      ).rejects.toBeInstanceOf(NoRouteError)
    }
    sdk.pool.resolveSwapExtraAccounts.mockResolvedValueOnce({
      ok: true,
      data: [{ pubkey: owner }],
    })
    await expect(buildCofferSwap(intent(), owner.toBase58())).rejects.toThrow(
      'Unexpected swap accounts'
    )
    expect(sdk.pool.buildSwapTx).not.toHaveBeenCalled()
  })

  it('refuses a weakened on-chain minimum or altered wallet destination', async () => {
    install()
    const normal = sdk.pool.buildSwapTx.getMockImplementation()!
    for (const redirect of [false, true]) {
      sdk.pool.buildSwapTx.mockImplementationOnce((params) => {
        const built = normal(params)
        const swap = built.data.instructions.at(-1)
        if (redirect) swap.keys[4].pubkey = new PublicKey(foreignPool)
        else swap.data.writeBigUInt64LE(1n, 16)
        return built
      })
      await expect(buildCofferSwap(intent(), owner.toBase58())).rejects.toThrow(
        'Unexpected Coffer swap instruction'
      )
    }
  })

  it('refuses stale minOut, oversized amounts, abnormal rent and unsafe slippage', async () => {
    const { mock } = install()
    await expect(
      buildCofferSwap(intent({ slippageBps: 101 }), owner.toBase58())
    ).rejects.toThrow('Invalid slippage')
    await expect(
      buildCofferSwap(intent({ amount: '18446744074' }), owner.toBase58())
    ).rejects.toBeInstanceOf(InvalidAmountError)
    sdk.pool.quoteSwap.mockReturnValueOnce({
      ok: true,
      data: { ...quote, minAmountOut: new SdkAmount(1) },
    })
    await expect(buildCofferSwap(intent(), owner.toBase58())).rejects.toThrow(
      'Coffer quote mismatch'
    )
    mock.getMinimumBalanceForRentExemption!.mockResolvedValueOnce(1_000_000_000)
    await expect(buildCofferSwap(intent(), owner.toBase58())).rejects.toThrow(
      'Invalid native token account funding'
    )
  })

  it('throws NoRouteError when no Coffer pool holds both mints', async () => {
    install({
      pools: [
        backendPool(usdcOnlyPool, 800_000, [SolanaMints.USDC]),
        backendPool(
          foreignPool,
          900_000,
          [SolanaMints.USDC, SolanaMints.wSOL],
          fixtureAddress(9)
        ),
      ],
    })

    await expect(
      buildCofferSwap(intent(), owner.toBase58())
    ).rejects.toBeInstanceOf(NoRouteError)
    expect(sdk.poolParams).toEqual([])
  })

  it('throws NoRouteError when the slippage floor rounds to zero', async () => {
    install()
    sdk.pool.quoteSwap.mockReturnValue({
      ok: true,
      data: { ...quote, amountOutReceived: new SdkAmount(1) },
    })

    await expect(
      buildCofferSwap(intent(), owner.toBase58())
    ).rejects.toBeInstanceOf(NoRouteError)
    expect(sdk.pool.buildSwapTx).not.toHaveBeenCalled()
  })

  it('throws InvalidAmountError for a malformed or zero amount', async () => {
    install()

    await expect(
      buildCofferSwap(intent({ amount: '0.0000000001' }), owner.toBase58())
    ).rejects.toBeInstanceOf(InvalidAmountError)
    await expect(
      buildCofferSwap(intent({ amount: '0' }), owner.toBase58())
    ).rejects.toBeInstanceOf(InvalidAmountError)
    expect(sdk.backend.getPoolsByTokenPair).not.toHaveBeenCalled()
  })
})
