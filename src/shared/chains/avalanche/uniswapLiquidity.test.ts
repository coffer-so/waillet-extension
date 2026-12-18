import {
  decodeFunctionData,
  encodeAbiParameters,
  encodeFunctionResult,
  isAddressEqual,
  keccak256,
  numberToHex,
} from 'viem'
import type { Hex } from 'viem'

import { AvalancheAddresses } from '@/shared/constants/tokens'
import { ChainNotAllowedError } from '@/shared/lib/errors'
import type { EvmAddress } from '@/shared/types/chain'
import type { SignRequest } from '@/shared/types/review'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { setAvalancheTransport } from './client'
import { ERC20_ABI } from './constants'
import { reviewEvmRequest } from './review'
import { createRpcMock } from './rpcMock'
import { reviewStamps } from './stamps'
import { InsufficientBalanceError, InvalidAmountError } from './transfer'
import {
  buildUniswapLP,
  computePoolAddress,
  getLiquidityForAmounts,
  getMintAmounts,
  getSqrtRatioAtTick,
  getUniswapLPDetails,
  LP_TICK_LOWER,
  LP_TICK_UPPER,
  POSITION_MANAGER_ABI,
  UNISWAP_V3_FACTORY_ABI,
  UNISWAP_V3_POOL_ABI,
  UniswapLiquidityError,
  UniswapV3Addresses,
} from './uniswapLiquidity'

const owner = TEST_ADDRESSES.avalanche
const WAVAX = AvalancheAddresses.WAVAX
const USDC = AvalancheAddresses.USDC
const NPM = UniswapV3Addresses.positionManager
const FACTORY = UniswapV3Addresses.factory
// WAVAX < USDC by address, so token0 = WAVAX.
const POOL = computePoolAddress(WAVAX, USDC, 3000)
const REF_POOL = computePoolAddress(WAVAX, USDC, 500)
// Live mainnet slot0 sqrtPrice of the 0.3% pool (2026-12-18).
const SQRT_PRICE = 193995946680416865934675n
const BLOCK_TIME = BigInt(Math.floor(Date.now() / 1000))

const ABI = [
  ...ERC20_ABI,
  ...POSITION_MANAGER_ABI,
  ...UNISWAP_V3_FACTORY_ABI,
  ...UNISWAP_V3_POOL_ABI,
] as const

const allowanceSlot = (base: bigint) =>
  keccak256(
    encodeAbiParameters(
      [{ type: 'address' }, { type: 'bytes32' }],
      [
        NPM,
        keccak256(
          encodeAbiParameters(
            [{ type: 'address' }, { type: 'uint256' }],
            [owner, base]
          )
        ),
      ]
    )
  )

const SLOTS = { [WAVAX]: allowanceSlot(4n), [USDC]: allowanceSlot(10n) }

type State = {
  wavaxBalance: bigint
  usdcBalance: bigint
  wavaxAllowance: bigint
  usdcAllowance: bigint
  npmFactory: EvmAddress
  getPool: (fee: number) => EvmAddress
  refSqrtPrice: bigint
  honorOverrides: boolean
  mintResult?: (desired0: bigint, desired1: bigint) => [bigint, bigint, bigint]
  code: (address: EvmAddress) => Hex
}

const baseState = (): State => ({
  wavaxBalance: 10n * 10n ** 18n,
  usdcBalance: 100_000_000n,
  wavaxAllowance: 0n,
  usdcAllowance: 0n,
  npmFactory: FACTORY,
  getPool: (fee) => computePoolAddress(WAVAX, USDC, fee),
  refSqrtPrice: SQRT_PRICE,
  honorOverrides: true,
  code: () => '0x6080',
})

type Override = { address: EvmAddress; stateDiff?: Record<string, Hex> }

const overriddenAllowance = (
  token: EvmAddress,
  overrides: Record<string, Override> | undefined,
  state: State
) => {
  if (!overrides || !state.honorOverrides) return undefined
  const entry = Object.entries(overrides).find(([address]) =>
    isAddressEqual(address as EvmAddress, token)
  )?.[1]
  const value = entry?.stateDiff?.[SLOTS[token as keyof typeof SLOTS]]
  return value === undefined ? undefined : BigInt(value)
}

const sqrtA = getSqrtRatioAtTick(LP_TICK_LOWER)
const sqrtB = getSqrtRatioAtTick(LP_TICK_UPPER)

const install = (patch: Partial<State> = {}) => {
  const state = { ...baseState(), ...patch }
  const mintCalls: { overrides: unknown }[] = []
  const mock = createRpcMock({
    eth_estimateGas: () => '0x493e0',
    eth_getBalance: () => numberToHex(10n ** 18n),
    eth_getTransactionCount: () => '0x7',
    eth_maxPriorityFeePerGas: () => '0x1',
    eth_getCode: ([address]) => state.code(address as EvmAddress),
    eth_getBlockByNumber: () => ({
      number: '0x10',
      hash: `0x${'11'.repeat(32)}`,
      parentHash: `0x${'22'.repeat(32)}`,
      timestamp: numberToHex(BLOCK_TIME),
      transactions: [],
      baseFeePerGas: '0x1',
      gasLimit: '0x1',
      gasUsed: '0x0',
    }),
    eth_call: (params) => {
      const [call, , overrides] = params as [
        { to: EvmAddress; data: Hex; from?: EvmAddress },
        unknown,
        Record<string, Override> | undefined,
      ]
      const { functionName, args } = decodeFunctionData({
        abi: ABI,
        data: call.data,
      })
      const out = (result: unknown) =>
        encodeFunctionResult({ abi: ABI, functionName, result } as never)
      const to = call.to
      if (isAddressEqual(to, NPM)) {
        if (functionName === 'factory') return out(state.npmFactory)
        if (functionName === 'WETH9') return out(WAVAX)
        if (functionName === 'mint') {
          mintCalls.push({ overrides })
          expect(isAddressEqual(call.from!, owner)).toBe(true)
          const p = (
            args as unknown as [
              { amount0Desired: bigint; amount1Desired: bigint },
            ]
          )[0]
          for (const [token, desired, base] of [
            [WAVAX, p.amount0Desired, state.wavaxAllowance],
            [USDC, p.amount1Desired, state.usdcAllowance],
          ] as const) {
            const allowance =
              overriddenAllowance(token, overrides, state) ?? base
            if (allowance < desired) throw new Error('STF')
          }
          const [liquidity, a0, a1] = state.mintResult
            ? state.mintResult(p.amount0Desired, p.amount1Desired)
            : (() => {
                const l = getLiquidityForAmounts(
                  SQRT_PRICE,
                  sqrtA,
                  sqrtB,
                  p.amount0Desired,
                  p.amount1Desired
                )
                const m = getMintAmounts(SQRT_PRICE, sqrtA, sqrtB, l)
                return [l, m.amount0, m.amount1] as [bigint, bigint, bigint]
              })()
          return out([7n, liquidity, a0, a1])
        }
      }
      if (isAddressEqual(to, FACTORY)) {
        if (functionName === 'feeAmountTickSpacing') return out(60)
        if (functionName === 'getPool')
          return out(
            state.getPool((args as [EvmAddress, EvmAddress, number])[2])
          )
      }
      if (isAddressEqual(to, POOL) || isAddressEqual(to, REF_POOL)) {
        const ref = isAddressEqual(to, REF_POOL)
        if (functionName === 'factory') return out(FACTORY)
        if (functionName === 'token0') return out(WAVAX)
        if (functionName === 'token1') return out(USDC)
        if (functionName === 'fee') return out(ref ? 500 : 3000)
        if (functionName === 'liquidity') return out(10n ** 15n)
        if (functionName === 'slot0')
          return out([
            ref ? state.refSqrtPrice : SQRT_PRICE,
            -258414,
            0,
            1,
            1,
            0,
            true,
          ])
      }
      if (isAddressEqual(to, WAVAX) || isAddressEqual(to, USDC)) {
        const isWavax = isAddressEqual(to, WAVAX)
        if (functionName === 'balanceOf')
          return out(isWavax ? state.wavaxBalance : state.usdcBalance)
        if (functionName === 'allowance')
          return out(
            overriddenAllowance(to, overrides, state) ??
              (isWavax ? state.wavaxAllowance : state.usdcAllowance)
          )
        if (functionName === 'approve') return out(true)
      }
      throw new Error(`unexpected call ${functionName} @ ${to}`)
    },
  })
  setAvalancheTransport(mock.transport)
  return { ...mock, mintCalls }
}

const decode = (request: SignRequest | undefined) => {
  if (request?.kind !== 'evm.transaction') throw new Error('kind')
  const { to, data, value } = request.transaction
  expect(value).toBeUndefined()
  if (isAddressEqual(to, NPM))
    return {
      to,
      ...decodeFunctionData({ abi: POSITION_MANAGER_ABI, data: data as Hex }),
    }
  return { to, ...decodeFunctionData({ abi: ERC20_ABI, data: data as Hex }) }
}

const intent = { wavax: '1', usdc: '10' }

afterEach(() => {
  setAvalancheTransport(null)
})

describe('local LP mint review', () => {
  const funded = { wavaxAllowance: 10n ** 18n, usdcAllowance: 10_000_000n }
  const localMint = async () => {
    install(funded)
    const [request] = await buildUniswapLP(intent, owner)
    if (request?.kind !== 'evm.transaction') throw new Error('missing mint')
    return request
  }
  it('binds both deposit limits and reviews the original request', async () => {
    const request = await localMint()
    request.source = { type: 'agent', chatSession: 'current' }
    const { args } = decodeFunctionData({
      abi: POSITION_MANAGER_ABI,
      data: request.transaction.data!,
    })
    const p = args![0]!
    const review = await reviewEvmRequest(request, owner)
    expect(review).toMatchObject({
      status: 'ok',
      counterparty: NPM,
      warnings: [],
      effects: [
        { type: 'balance', token: { id: WAVAX }, delta: -p.amount0Desired },
        { type: 'balance', token: { id: USDC }, delta: -p.amount1Desired },
      ],
    })
    expect(getUniswapLPDetails(request)?.map((r) => r.label)).toEqual([
      'Maximum deposit',
      'Minimum deposit',
      'Position owner',
      'Deadline',
    ])
    expect(Object.isFrozen(request.transaction)).toBe(true)
    expect(Object.isFrozen(request)).toBe(true)
  })

  it('refuses copied or altered agent mints and never trusts arbitrary dApp bytes', async () => {
    const request = await localMint()
    const copy = { ...request }
    expect((await reviewEvmRequest(copy, owner)).status).toBe('wouldFail')
    expect(getUniswapLPDetails(copy)).toBeUndefined()
    const dapp = {
      ...request,
      source: {
        type: 'dapp' as const,
        origin: 'https://example.org',
        requestId: '1',
      },
    }
    expect((await reviewEvmRequest(dapp, owner)).warnings).toContain(
      'unknownContract'
    )
    expect((await reviewEvmRequest(request, USDC)).status).toBe('wouldFail')
    const original = request.transaction
    for (const change of [
      { to: USDC },
      { data: '0x01' as Hex },
      { value: '0x1' },
      { gas: '0x7' },
      { nonce: 1 },
    ]) {
      request.transaction = { ...original, ...change }
      expect((await reviewEvmRequest(request, owner)).status).toBe('wouldFail')
      expect(reviewStamps.has(request)).toBe(false)
      expect(getUniswapLPDetails(request)).toBeUndefined()
    }
  })

  it('refuses expired mints and fresh simulations outside the quoted bounds', async () => {
    const request = await localMint()
    install({ ...funded, mintResult: () => [1n, 0n, 0n] })
    expect((await reviewEvmRequest(request, owner)).status).toBe('wouldFail')
    expect(reviewStamps.has(request)).toBe(false)
    const clock = vi
      .spyOn(Date, 'now')
      .mockReturnValue(Number(BLOCK_TIME + 1200n) * 1000)
    try {
      expect((await reviewEvmRequest(request, owner)).undeterminedReason).toBe(
        'planQuoteExpired'
      )
      expect(getUniswapLPDetails(request)).toBeUndefined()
      expect(reviewStamps.has(request)).toBe(false)
    } finally {
      clock.mockRestore()
    }
  })
})

describe('getSqrtRatioAtTick', () => {
  it('matches TickMath constants', () => {
    expect(getSqrtRatioAtTick(-887272)).toBe(4295128739n)
    expect(getSqrtRatioAtTick(887272)).toBe(
      1461446703485210103287273052203988822378723970342n
    )
    expect(getSqrtRatioAtTick(0)).toBe(1n << 96n)
  })
})

describe('buildUniswapLP', () => {
  it('approves exact amounts then mints full-range 0.3% with slippage bounds', async () => {
    const { mintCalls } = install()

    const requests = await buildUniswapLP(intent, owner)
    const [approve0, approve1, mint] = requests.map(decode)

    expect(requests).toHaveLength(3)
    const params = (mint!.args as unknown as [unknown])[0] as {
      token0: EvmAddress
      token1: EvmAddress
      fee: number
      tickLower: number
      tickUpper: number
      amount0Desired: bigint
      amount1Desired: bigint
      amount0Min: bigint
      amount1Min: bigint
      recipient: EvmAddress
      deadline: bigint
    }
    expect(mint!.functionName).toBe('mint')
    expect(params).toMatchObject({
      token0: WAVAX,
      token1: USDC,
      fee: 3000,
      tickLower: -887220,
      tickUpper: 887220,
      recipient: owner,
      deadline: BLOCK_TIME + 1200n,
    })
    expect(params.amount0Desired).toBeLessThanOrEqual(10n ** 18n)
    expect(params.amount1Desired).toBeLessThanOrEqual(10_000_000n)
    expect(params.amount0Desired).toBeGreaterThan(0n)
    expect(params.amount1Desired).toBeGreaterThan(0n)
    expect(params.amount0Min).toBe((params.amount0Desired * 9950n) / 10000n)
    expect(params.amount1Min).toBe((params.amount1Desired * 9950n) / 10000n)
    expect(approve0).toEqual({
      to: WAVAX,
      functionName: 'approve',
      args: [NPM, params.amount0Desired],
    })
    expect(approve1).toEqual({
      to: USDC,
      functionName: 'approve',
      args: [NPM, params.amount1Desired],
    })
    expect(mintCalls).toHaveLength(1)
    const overrides = mintCalls[0]!.overrides as Record<string, Override>
    expect(Object.keys(overrides)).toHaveLength(2)
  })

  it('skips approvals and overrides when allowances already cover the mint', async () => {
    const { mintCalls } = install({
      wavaxAllowance: 10n ** 18n,
      usdcAllowance: 10_000_000n,
    })

    const requests = await buildUniswapLP(intent, owner)

    expect(requests.map((r) => decode(r).functionName)).toEqual(['mint'])
    expect(mintCalls[0]!.overrides).toBeUndefined()
  })

  it('approves only the leg whose allowance is short', async () => {
    install({ wavaxAllowance: 10n ** 18n })

    const requests = (await buildUniswapLP(intent, owner)).map(decode)

    expect(requests.map((r) => [r.to, r.functionName])).toEqual([
      [USDC, 'approve'],
      [NPM, 'mint'],
    ])
  })

  it('fails closed when the position manager points to another factory', async () => {
    install({ npmFactory: '0x000000000000000000000000000000000000dEaD' })

    await expect(buildUniswapLP(intent, owner)).rejects.toBeInstanceOf(
      UniswapLiquidityError
    )
  })

  it('fails closed when the factory returns an unexpected pool', async () => {
    install({ getPool: () => '0x000000000000000000000000000000000000bEEF' })

    await expect(buildUniswapLP(intent, owner)).rejects.toBeInstanceOf(
      UniswapLiquidityError
    )
  })

  it('fails closed when a contract has no code', async () => {
    install({ code: (a) => (isAddressEqual(a, NPM) ? '0x' : '0x6080') })

    await expect(buildUniswapLP(intent, owner)).rejects.toBeInstanceOf(
      UniswapLiquidityError
    )
  })

  it('fails closed when the pool price deviates from the reference pool', async () => {
    install({ refSqrtPrice: (SQRT_PRICE * 100n) / 102n })

    await expect(buildUniswapLP(intent, owner)).rejects.toThrow(/reference/)
  })

  it('fails closed when the simulated mint lands below the minimums', async () => {
    install({
      mintResult: (d0, d1) => [1n, (d0 * 9900n) / 10000n, d1],
    })

    await expect(buildUniswapLP(intent, owner)).rejects.toThrow(/slippage/)
  })

  it('fails closed when the allowance override cannot be verified', async () => {
    install({ honorOverrides: false })

    await expect(buildUniswapLP(intent, owner)).rejects.toThrow(/override/)
  })

  it('throws InsufficientBalanceError when USDC is short', async () => {
    install({ usdcBalance: 9_999_999n })

    await expect(buildUniswapLP(intent, owner)).rejects.toBeInstanceOf(
      InsufficientBalanceError
    )
  })

  it('throws InvalidAmountError before any RPC call', async () => {
    const { calls } = install()

    await expect(
      buildUniswapLP({ wavax: '0', usdc: '10' }, owner)
    ).rejects.toBeInstanceOf(InvalidAmountError)
    expect(calls).toEqual([])
  })

  it('rejects a non-Avalanche chain', async () => {
    const mock = createRpcMock({ eth_chainId: () => '0x1' })
    setAvalancheTransport(mock.transport)

    await expect(buildUniswapLP(intent, owner)).rejects.toBeInstanceOf(
      ChainNotAllowedError
    )
  })
})
