import {
  encodeAbiParameters,
  encodeFunctionData,
  getAddress,
  getContractAddress,
  isAddressEqual,
  keccak256,
  maxUint256,
  numberToHex,
} from 'viem'
import type { ContractFunctionArgs, StateOverride } from 'viem'

import { AvalancheAddresses, TokenDictionary } from '@/shared/constants/tokens'
import type { EvmAddress } from '@/shared/types/chain'
import { REVIEW_TTL_MS } from '@/shared/types/review'
import type { SignRequest } from '@/shared/types/review'
import { formatRawAmount } from '@/shared/utils/amount'

import { assertAvalancheMainnet, getAvalancheClient } from './client'
import type { AvalancheClient } from './client'
import { BASIS_POINTS, ERC20_ABI } from './constants'
import {
  evmTransactionRequest,
  InsufficientBalanceError,
  parseIntentAmount,
} from './transfer'

export type UniswapLPIntent = { wavax: string; usdc: string }

export class UniswapLiquidityError extends Error {
  override name = 'UniswapLiquidityError'
  constructor(reason: string) {
    super(`Uniswap liquidity check failed: ${reason}`)
  }
}

// Uniswap V3 Avalanche C-chain deployment (verified on-chain 2026-12-18:
// positionManager.factory() and WETH9() match, pool = CREATE2 address).
export const UniswapV3Addresses = {
  factory: '0x740b1c1de25031C31FF4fC9A62f554A55cdC1baD',
  positionManager: '0x655C406EBFa14EE2006250925e54ec43AD184f8B',
} as const satisfies Record<string, EvmAddress>

export const UNISWAP_V3_POOL_INIT_CODE_HASH =
  '0xe34f199b19b2b4f47f68442619d555527d244f78a3297ea89325f843f87b8b54' as const

export const LP_POOL_FEE = 3000
export const LP_TICK_SPACING = 60
export const LP_TICK_LOWER = -887220
export const LP_TICK_UPPER = 887220
export const LP_SLIPPAGE_BPS = 50n
export const LP_DEADLINE_SECONDS = 1200n
// Fee tier used as an independent price reference against manipulation.
export const LP_REFERENCE_FEE = 500
export const LP_REFERENCE_MAX_DEVIATION_BPS = 200n

// Storage slots of allowance mappings, used only for simulation overrides.
// Each override is verified by reading allowance() back before use.
const ALLOWANCE_SLOTS: Record<string, bigint> = {
  [AvalancheAddresses.WAVAX.toLowerCase()]: 4n,
  [AvalancheAddresses.USDC.toLowerCase()]: 10n,
}

export const UNISWAP_V3_FACTORY_ABI = [
  {
    type: 'function',
    name: 'getPool',
    stateMutability: 'view',
    inputs: [
      { name: 'tokenA', type: 'address' },
      { name: 'tokenB', type: 'address' },
      { name: 'fee', type: 'uint24' },
    ],
    outputs: [{ name: 'pool', type: 'address' }],
  },
  {
    type: 'function',
    name: 'feeAmountTickSpacing',
    stateMutability: 'view',
    inputs: [{ name: 'fee', type: 'uint24' }],
    outputs: [{ name: '', type: 'int24' }],
  },
] as const

export const UNISWAP_V3_POOL_ABI = [
  {
    type: 'function',
    name: 'factory',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'function',
    name: 'token0',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'function',
    name: 'token1',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'function',
    name: 'fee',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint24' }],
  },
  {
    type: 'function',
    name: 'liquidity',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint128' }],
  },
  {
    type: 'function',
    name: 'slot0',
    stateMutability: 'view',
    inputs: [],
    outputs: [
      { name: 'sqrtPriceX96', type: 'uint160' },
      { name: 'tick', type: 'int24' },
      { name: 'observationIndex', type: 'uint16' },
      { name: 'observationCardinality', type: 'uint16' },
      { name: 'observationCardinalityNext', type: 'uint16' },
      { name: 'feeProtocol', type: 'uint8' },
      { name: 'unlocked', type: 'bool' },
    ],
  },
] as const

export const POSITION_MANAGER_ABI = [
  {
    type: 'function',
    name: 'factory',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'function',
    name: 'WETH9',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'function',
    name: 'mint',
    stateMutability: 'payable',
    inputs: [
      {
        name: 'params',
        type: 'tuple',
        components: [
          { name: 'token0', type: 'address' },
          { name: 'token1', type: 'address' },
          { name: 'fee', type: 'uint24' },
          { name: 'tickLower', type: 'int24' },
          { name: 'tickUpper', type: 'int24' },
          { name: 'amount0Desired', type: 'uint256' },
          { name: 'amount1Desired', type: 'uint256' },
          { name: 'amount0Min', type: 'uint256' },
          { name: 'amount1Min', type: 'uint256' },
          { name: 'recipient', type: 'address' },
          { name: 'deadline', type: 'uint256' },
        ],
      },
    ],
    outputs: [
      { name: 'tokenId', type: 'uint256' },
      { name: 'liquidity', type: 'uint128' },
      { name: 'amount0', type: 'uint256' },
      { name: 'amount1', type: 'uint256' },
    ],
  },
] as const

type MintParams = ContractFunctionArgs<
  typeof POSITION_MANAGER_ABI,
  'payable',
  'mint'
>[0]
const localMints = new WeakMap<SignRequest, Readonly<MintParams>>()

const mintData = (params: MintParams) =>
  encodeFunctionData({
    abi: POSITION_MANAGER_ABI,
    functionName: 'mint',
    args: [params],
  })

// Only the original request can use this assessment. Re-encoding binds all
// limits, tokens, ticks, recipient and deadline to the simulated call.
export const checkedLocalMint = (request: SignRequest, owner: EvmAddress) => {
  const params = localMints.get(request)
  if (!params) {
    if (
      request.kind === 'evm.transaction' &&
      request.source.type === 'agent' &&
      request.transaction.to.toLowerCase() ===
        UniswapV3Addresses.positionManager.toLowerCase()
    )
      return 'planQuoteUnavailable'
    return undefined
  }
  if (
    request.kind !== 'evm.transaction' ||
    request.source.type !== 'agent' ||
    !isAddressEqual(owner, params.recipient) ||
    request.transaction.to !== UniswapV3Addresses.positionManager ||
    request.transaction.data !== mintData(params) ||
    request.transaction.value !== undefined ||
    request.transaction.gas !== undefined ||
    request.transaction.nonce !== undefined
  )
    return 'planQuoteMismatch'
  const now = BigInt(Date.now())
  if (
    params.deadline * 1000n <= now + BigInt(REVIEW_TTL_MS) ||
    params.deadline * 1000n > now + (LP_DEADLINE_SECONDS + 60n) * 1000n
  )
    return 'planQuoteExpired'
  return params
}

export const getUniswapLPDetails = (request: SignRequest) => {
  const params = localMints.get(request)
  if (!params || checkedLocalMint(request, params.recipient) !== params)
    return undefined
  const legs = (a: bigint, b: bigint) =>
    `${formatRawAmount(a, 18)} WAVAX + ${formatRawAmount(b, 6)} USDC`
  return [
    {
      label: 'Maximum deposit',
      value: legs(params.amount0Desired, params.amount1Desired),
    },
    {
      label: 'Minimum deposit',
      value: legs(params.amount0Min, params.amount1Min),
    },
    { label: 'Position owner', value: params.recipient },
    {
      label: 'Deadline',
      value: new Date(Number(params.deadline) * 1000).toISOString(),
    },
  ]
}

const ensure: (condition: boolean, reason: string) => asserts condition = (
  condition,
  reason
) => {
  if (!condition) throw new UniswapLiquidityError(reason)
}

// ---- Uniswap V3 math (TickMath, LiquidityAmounts, SqrtPriceMath) ----

const Q96 = 1n << 96n
const MAX_UINT128 = (1n << 128n) - 1n

const TICK_FACTORS: [bigint, bigint][] = [
  [0x2n, 0xfff97272373d413259a46990580e213an],
  [0x4n, 0xfff2e50f5f656932ef12357cf3c7fdccn],
  [0x8n, 0xffe5caca7e10e4e61c3624eaa0941cd0n],
  [0x10n, 0xffcb9843d60f6159c9db58835c926644n],
  [0x20n, 0xff973b41fa98c081472e6896dfb254c0n],
  [0x40n, 0xff2ea16466c96a3843ec78b326b52861n],
  [0x80n, 0xfe5dee046a99a2a811c461f1969c3053n],
  [0x100n, 0xfcbe86c7900a88aedcffc83b479aa3a4n],
  [0x200n, 0xf987a7253ac413176f2b074cf7815e54n],
  [0x400n, 0xf3392b0822b70005940c7a398e4b70f3n],
  [0x800n, 0xe7159475a2c29b7443b29c7fa6e889d9n],
  [0x1000n, 0xd097f3bdfd2022b8845ad8f792aa5825n],
  [0x2000n, 0xa9f746462d870fdf8a65dc1f90e061e5n],
  [0x4000n, 0x70d869a156d2a1b890bb3df62baf32f7n],
  [0x8000n, 0x31be135f97d08fd981231505542fcfa6n],
  [0x10000n, 0x9aa508b5b7a84e1c677de54f3e99bc9n],
  [0x20000n, 0x5d6af8dedb81196699c329225ee604n],
  [0x40000n, 0x2216e584f5fa1ea926041bedfe98n],
  [0x80000n, 0x48a170391f7dc42444e8fa2n],
]

export const getSqrtRatioAtTick = (tick: number): bigint => {
  ensure(Number.isInteger(tick) && Math.abs(tick) <= 887272, 'tick')
  const absTick = BigInt(Math.abs(tick))
  let ratio =
    (absTick & 1n) !== 0n
      ? 0xfffcb933bd6fad37aa2d162d1a594001n
      : 0x100000000000000000000000000000000n
  for (const [bit, factor] of TICK_FACTORS)
    if ((absTick & bit) !== 0n) ratio = (ratio * factor) >> 128n
  if (tick > 0) ratio = maxUint256 / ratio
  return (ratio >> 32n) + (ratio % (1n << 32n) === 0n ? 0n : 1n)
}

const mulDivUp = (a: bigint, b: bigint, d: bigint) => {
  const p = a * b
  return p / d + (p % d === 0n ? 0n : 1n)
}

const divUp = (a: bigint, d: bigint) => a / d + (a % d === 0n ? 0n : 1n)

export const getLiquidityForAmounts = (
  sqrtPrice: bigint,
  sqrtA: bigint,
  sqrtB: bigint,
  amount0: bigint,
  amount1: bigint
) => {
  ensure(sqrtA < sqrtPrice && sqrtPrice < sqrtB, 'price out of range')
  const l0 = (amount0 * ((sqrtPrice * sqrtB) / Q96)) / (sqrtB - sqrtPrice)
  const l1 = (amount1 * Q96) / (sqrtPrice - sqrtA)
  const liquidity = l0 < l1 ? l0 : l1
  ensure(liquidity <= MAX_UINT128, 'liquidity overflow')
  return liquidity
}

// Amounts the pool charges for `liquidity` (rounded up, as in pool.mint).
export const getMintAmounts = (
  sqrtPrice: bigint,
  sqrtA: bigint,
  sqrtB: bigint,
  liquidity: bigint
) => ({
  amount0: divUp(
    mulDivUp(liquidity << 96n, sqrtB - sqrtPrice, sqrtB),
    sqrtPrice
  ),
  amount1: mulDivUp(liquidity, sqrtPrice - sqrtA, Q96),
})

// ---- on-chain verification ----

const poolSalt = (token0: EvmAddress, token1: EvmAddress, fee: number) =>
  keccak256(
    encodeAbiParameters(
      [{ type: 'address' }, { type: 'address' }, { type: 'uint24' }],
      [token0, token1, fee]
    )
  )

export const computePoolAddress = (
  token0: EvmAddress,
  token1: EvmAddress,
  fee: number
) =>
  getContractAddress({
    opcode: 'CREATE2',
    from: UniswapV3Addresses.factory,
    salt: poolSalt(token0, token1, fee),
    bytecodeHash: UNISWAP_V3_POOL_INIT_CODE_HASH,
  })

const sortTokens = (a: EvmAddress, b: EvmAddress): [EvmAddress, EvmAddress] =>
  BigInt(a) < BigInt(b) ? [a, b] : [b, a]

const assertCode = async (client: AvalancheClient, address: EvmAddress) => {
  const code = await client.getCode({ address })
  ensure(!!code && code !== '0x', `no code at ${address}`)
}

const verifyPositionManager = async (client: AvalancheClient) => {
  const pm = UniswapV3Addresses.positionManager
  await Promise.all([
    assertCode(client, UniswapV3Addresses.factory),
    assertCode(client, pm),
  ])
  const [factory, weth9, spacing] = await Promise.all([
    client.readContract({
      address: pm,
      abi: POSITION_MANAGER_ABI,
      functionName: 'factory',
    }),
    client.readContract({
      address: pm,
      abi: POSITION_MANAGER_ABI,
      functionName: 'WETH9',
    }),
    client.readContract({
      address: UniswapV3Addresses.factory,
      abi: UNISWAP_V3_FACTORY_ABI,
      functionName: 'feeAmountTickSpacing',
      args: [LP_POOL_FEE],
    }),
  ])
  ensure(isAddressEqual(factory, UniswapV3Addresses.factory), 'factory')
  ensure(isAddressEqual(weth9, AvalancheAddresses.WAVAX), 'WETH9')
  ensure(spacing === LP_TICK_SPACING, 'tick spacing')
}

const readVerifiedPool = async (
  client: AvalancheClient,
  token0: EvmAddress,
  token1: EvmAddress,
  fee: number
) => {
  const expected = computePoolAddress(token0, token1, fee)
  const pool = await client.readContract({
    address: UniswapV3Addresses.factory,
    abi: UNISWAP_V3_FACTORY_ABI,
    functionName: 'getPool',
    args: [token0, token1, fee],
  })
  ensure(isAddressEqual(pool, expected), `pool address fee ${fee}`)
  await assertCode(client, expected)
  const read = <F extends 'factory' | 'token0' | 'token1' | 'fee'>(
    functionName: F
  ) =>
    client.readContract({
      address: expected,
      abi: UNISWAP_V3_POOL_ABI,
      functionName,
    })
  const [poolFactory, poolToken0, poolToken1, poolFee, liquidity, slot0] =
    await Promise.all([
      read('factory'),
      read('token0'),
      read('token1'),
      read('fee'),
      client.readContract({
        address: expected,
        abi: UNISWAP_V3_POOL_ABI,
        functionName: 'liquidity',
      }),
      client.readContract({
        address: expected,
        abi: UNISWAP_V3_POOL_ABI,
        functionName: 'slot0',
      }),
    ])
  ensure(
    isAddressEqual(poolFactory as EvmAddress, UniswapV3Addresses.factory),
    'pool factory'
  )
  ensure(isAddressEqual(poolToken0 as EvmAddress, token0), 'pool token0')
  ensure(isAddressEqual(poolToken1 as EvmAddress, token1), 'pool token1')
  ensure(poolFee === fee, 'pool fee')
  ensure(liquidity > 0n, `pool liquidity fee ${fee}`)
  const [sqrtPriceX96, , , , , , unlocked] = slot0
  ensure(unlocked, 'pool locked')
  ensure(sqrtPriceX96 > 0n, 'pool price')
  return { address: expected, sqrtPriceX96 }
}

const assertPriceNearReference = (price: bigint, reference: bigint) => {
  const ratioBps = (price * price * BASIS_POINTS) / (reference * reference)
  ensure(
    ratioBps >= BASIS_POINTS - LP_REFERENCE_MAX_DEVIATION_BPS &&
      ratioBps <= BASIS_POINTS + LP_REFERENCE_MAX_DEVIATION_BPS,
    'pool price deviates from reference pool'
  )
}

const allowanceSlot = (token: EvmAddress, owner: EvmAddress) => {
  const base = ALLOWANCE_SLOTS[token.toLowerCase()]
  ensure(base !== undefined, 'token not allowed')
  const inner = keccak256(
    encodeAbiParameters(
      [{ type: 'address' }, { type: 'uint256' }],
      [owner, base]
    )
  )
  return keccak256(
    encodeAbiParameters(
      [{ type: 'address' }, { type: 'bytes32' }],
      [UniswapV3Addresses.positionManager, inner]
    )
  )
}

const word = (value: bigint) => numberToHex(value, { size: 32 })

// ---- builder ----

type TokenLeg = {
  token: EvmAddress
  symbol: string
  amount: bigint
  balance: bigint
  allowance: bigint
}

const readLeg = async (
  client: AvalancheClient,
  token: { id: EvmAddress; symbol: string },
  amount: bigint,
  owner: EvmAddress
): Promise<TokenLeg> => {
  const [balance, allowance] = await Promise.all([
    client.readContract({
      address: token.id,
      abi: ERC20_ABI,
      functionName: 'balanceOf',
      args: [owner],
    }),
    client.readContract({
      address: token.id,
      abi: ERC20_ABI,
      functionName: 'allowance',
      args: [owner, UniswapV3Addresses.positionManager],
    }),
  ])
  if (balance < amount) throw new InsufficientBalanceError(token.symbol)
  return { token: token.id, symbol: token.symbol, amount, balance, allowance }
}

const simulateApproval = async (
  client: AvalancheClient,
  owner: EvmAddress,
  token: EvmAddress,
  amount: bigint
) => {
  const { result } = await client.simulateContract({
    account: owner,
    address: token,
    abi: ERC20_ABI,
    functionName: 'approve',
    args: [UniswapV3Addresses.positionManager, amount],
  })
  ensure(result === true, 'approve simulation')
}

export const buildUniswapLP = async (
  intent: UniswapLPIntent,
  owner: string
): Promise<SignRequest[]> => {
  const { WAVAX, USDC } = TokenDictionary.avalanche
  const wavaxAmount = parseIntentAmount(intent.wavax, WAVAX.decimals)
  const usdcAmount = parseIntentAmount(intent.usdc, USDC.decimals)
  const account = getAddress(owner)
  const client = getAvalancheClient()
  await assertAvalancheMainnet(client)
  await verifyPositionManager(client)

  const [token0, token1] = sortTokens(WAVAX.id, USDC.id)
  const [pool, reference] = await Promise.all([
    readVerifiedPool(client, token0, token1, LP_POOL_FEE),
    readVerifiedPool(client, token0, token1, LP_REFERENCE_FEE),
  ])
  assertPriceNearReference(pool.sqrtPriceX96, reference.sqrtPriceX96)

  const [wavaxLeg, usdcLeg] = await Promise.all([
    readLeg(client, WAVAX, wavaxAmount, account),
    readLeg(client, USDC, usdcAmount, account),
  ])
  const [leg0, leg1] = isAddressEqual(token0, WAVAX.id)
    ? [wavaxLeg, usdcLeg]
    : [usdcLeg, wavaxLeg]

  const sqrtA = getSqrtRatioAtTick(LP_TICK_LOWER)
  const sqrtB = getSqrtRatioAtTick(LP_TICK_UPPER)
  const price = pool.sqrtPriceX96
  // Shrink desired amounts to what the pool will charge, so approvals are
  // exact and no residual allowance is left beyond rounding.
  const liquidity = getLiquidityForAmounts(
    price,
    sqrtA,
    sqrtB,
    leg0.amount,
    leg1.amount
  )
  ensure(liquidity > 0n, 'zero liquidity')
  const used = getMintAmounts(price, sqrtA, sqrtB, liquidity)
  const desired0 = used.amount0 < leg0.amount ? used.amount0 : leg0.amount
  const desired1 = used.amount1 < leg1.amount ? used.amount1 : leg1.amount
  const finalLiquidity = getLiquidityForAmounts(
    price,
    sqrtA,
    sqrtB,
    desired0,
    desired1
  )
  ensure(finalLiquidity > 0n, 'zero liquidity')
  const expected = getMintAmounts(price, sqrtA, sqrtB, finalLiquidity)
  ensure(
    expected.amount0 > 0n &&
      expected.amount1 > 0n &&
      expected.amount0 <= desired0 &&
      expected.amount1 <= desired1,
    'mint amounts'
  )
  const keep = BASIS_POINTS - LP_SLIPPAGE_BPS
  const amount0Min = (expected.amount0 * keep) / BASIS_POINTS
  const amount1Min = (expected.amount1 * keep) / BASIS_POINTS
  ensure(amount0Min > 0n && amount1Min > 0n, 'zero minimum deposit')

  const block = await client.getBlock({ blockTag: 'latest' })
  const deadline = block.timestamp + LP_DEADLINE_SECONDS
  const params = {
    token0,
    token1,
    fee: LP_POOL_FEE,
    tickLower: LP_TICK_LOWER,
    tickUpper: LP_TICK_UPPER,
    amount0Desired: desired0,
    amount1Desired: desired1,
    amount0Min,
    amount1Min,
    recipient: account,
    deadline,
  }

  const approvals = [
    { leg: leg0, amount: desired0 },
    { leg: leg1, amount: desired1 },
  ].filter(({ leg, amount }) => leg.allowance < amount)

  const stateOverride: StateOverride = approvals.map(({ leg, amount }) => ({
    address: leg.token,
    stateDiff: [
      { slot: allowanceSlot(leg.token, account), value: word(amount) },
    ],
  }))

  for (const { leg, amount } of approvals) {
    await simulateApproval(client, account, leg.token, amount)
    const overridden = await client.readContract({
      address: leg.token,
      abi: ERC20_ABI,
      functionName: 'allowance',
      args: [account, UniswapV3Addresses.positionManager],
      stateOverride,
    })
    ensure(overridden === amount, `allowance override ${leg.symbol}`)
  }

  const { result } = await client.simulateContract({
    account,
    address: UniswapV3Addresses.positionManager,
    abi: POSITION_MANAGER_ABI,
    functionName: 'mint',
    args: [params],
    value: 0n,
    ...(stateOverride.length ? { stateOverride } : {}),
  })
  const [, simLiquidity, simAmount0, simAmount1] = result
  ensure(simLiquidity > 0n, 'simulated liquidity')
  ensure(
    simAmount0 >= amount0Min &&
      simAmount0 <= desired0 &&
      simAmount1 >= amount1Min &&
      simAmount1 <= desired1,
    'simulated amounts outside slippage bounds'
  )

  const approveRequests = approvals.map(({ leg, amount }) =>
    evmTransactionRequest({
      to: leg.token,
      data: encodeFunctionData({
        abi: ERC20_ABI,
        functionName: 'approve',
        args: [UniswapV3Addresses.positionManager, amount],
      }),
    })
  )
  const mint = evmTransactionRequest({
    to: UniswapV3Addresses.positionManager,
    data: mintData(params),
  })
  localMints.set(mint, Object.freeze(params))
  return [...approveRequests, mint]
}
