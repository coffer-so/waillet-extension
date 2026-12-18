import {
  encodeFunctionData,
  getAddress,
  hexToBigInt,
  isAddress,
  isAddressEqual,
  maxUint256,
  parseAbi,
  zeroAddress,
} from 'viem'
import type { Hex } from 'viem'

import { AVALANCHE_CHAIN_ID } from '@/shared/config/chains'
import {
  AVALANCHE_POOL_FEES,
  AVALANCHE_SWAP_OUTPUTS,
  AvalancheAddresses,
  TokenDictionary,
} from '@/shared/constants/tokens'
import type {
  AvalancheAavePlan,
  AvalancheApproval,
  AvalanchePlan,
  AvalancheSendPlan,
  AvalancheSwapPlan,
  TransactionStep,
} from '@/shared/lib/walletUi'
import type { EvmAddress } from '@/shared/types/chain'
import type { RequestSource, SignRequest } from '@/shared/types/review'
import { parseDecimalAmount } from '@/shared/utils/amount'

import type { AvalancheClient } from './client'
import {
  AAVE_POOL_ABI,
  AAVE_REFERRAL_CODE,
  AAVE_VARIABLE_RATE_MODE,
  BASIS_POINTS,
  ERC20_ABI,
  SWAP_ROUTER_ABI,
  UNISWAP_POOL_FEE,
} from './constants'
import { bindWithdrawal, withdrawalProblem } from './withdrawal'

export class AvalanchePlanMismatchError extends Error {
  override name = 'AvalanchePlanMismatchError'
  constructor(reason: string) {
    super(`Avalanche plan does not match: ${reason}`)
  }
}

export type AvalanchePlanIntent =
  | {
      kind: 'avalanche-send'
      asset: string
      amount: string
      recipient: string
    }
  | {
      kind: 'avalanche-swap'
      tokenIn: 'AVAX' | 'WAVAX'
      tokenOut: AvalancheSwapPlan['tokenOut']
      amount: bigint | { shareBps: number }
      slippageBps: number
    }
  | {
      kind: 'avalanche-aave'
      operation: AvalancheAavePlan['operation']
      asset: AvalancheAavePlan['asset']
      amount: bigint | 'all'
    }

type PlanCheck =
  | { kind: 'nativeRecipient'; recipient: EvmAddress }
  | {
      kind: 'token'
      token: EvmAddress
      decimals: number
      owner: EvmAddress
      amount: bigint
    }
  | {
      kind: 'swap'
      native: boolean
      output: EvmAddress
      fee: number
      compareTiers: boolean
      shareBps: number | null
      owner: EvmAddress
      amount: bigint
      expectedOut: bigint
      minOut: bigint
      slippageBps: number
      deadline: number
    }

const planChecks = new WeakMap<SignRequest, PlanCheck>()

const ensure: (condition: boolean, reason: string) => asserts condition = (
  condition,
  reason
) => {
  if (!condition) throw new AvalanchePlanMismatchError(reason)
}

const same = (left: string, right: string) =>
  isAddress(left, { strict: false }) &&
  isAddress(right, { strict: false }) &&
  isAddressEqual(left, right)

const sameData = (left: string, right: string) =>
  left.toLowerCase() === right.toLowerCase()

const quantity = (value: string) => hexToBigInt(value as Hex)

const scaled = (amount: string, decimals: number) => {
  try {
    return parseDecimalAmount(amount, decimals)
  } catch {
    return null
  }
}

const PinnedTokens = {
  USDC: TokenDictionary.avalanche.USDC,
  WAVAX: TokenDictionary.avalanche.WAVAX,
} as const

const toRequest = (
  source: RequestSource,
  transaction: { to: string; data: string; value: string }
): Extract<SignRequest, { kind: 'evm.transaction' }> => ({
  kind: 'evm.transaction',
  source,
  transaction: {
    to: getAddress(transaction.to),
    value: transaction.value,
    ...(transaction.data === '0x' ? {} : { data: transaction.data as Hex }),
  },
})

const ensureCommon = (
  plan: { chainId: number; from: string },
  owner: EvmAddress
) => {
  ensure(plan.chainId === AVALANCHE_CHAIN_ID, 'chain')
  ensure(same(plan.from, owner), 'from')
}

const ensureRecipient = (
  recipient: string,
  owner: EvmAddress,
  token: string | null
) => {
  ensure(isAddress(recipient, { strict: false }), 'recipient')
  ensure(!same(recipient, zeroAddress), 'recipient')
  ensure(!same(recipient, owner), 'recipient')
  ensure(token === null || !same(recipient, token), 'recipient')
}

const expectedSendToken = (plan: AvalancheSendPlan, intentAsset: string) => {
  if (plan.asset === 'AVAX') return null
  if (plan.asset === 'ERC20') {
    ensure(isAddress(intentAsset, { strict: false }), 'asset')
    return intentAsset
  }
  const pinned = PinnedTokens[plan.asset]
  ensure(plan.decimals === pinned.decimals, 'decimals')
  return pinned.id
}

const verifySend = (
  plan: AvalancheSendPlan,
  owner: EvmAddress,
  intent: Extract<AvalanchePlanIntent, { kind: 'avalanche-send' }>,
  source: RequestSource
): SignRequest[] => {
  ensure(same(intent.recipient, plan.recipient), 'intentRecipient')
  const assetMatches =
    plan.asset === 'ERC20'
      ? same(intent.asset, plan.token ?? '')
      : intent.asset.toUpperCase() === plan.asset
  ensure(assetMatches, 'intentAsset')
  const amount = BigInt(plan.amount)
  ensure(scaled(intent.amount, plan.decimals) === amount, 'intentAmount')
  const token = expectedSendToken(plan, intent.asset)
  ensureRecipient(plan.recipient, owner, token)
  const recipient = getAddress(plan.recipient)
  if (token === null) {
    ensure(plan.token === null, 'token')
    ensure(plan.decimals === 18, 'decimals')
    ensure(same(plan.to, plan.recipient), 'to')
    ensure(plan.data === '0x', 'data')
    ensure(quantity(plan.value) === amount, 'value')
    const request = toRequest(source, plan)
    planChecks.set(request, { kind: 'nativeRecipient', recipient })
    return [request]
  }
  ensure(plan.token !== null && same(plan.token, token), 'token')
  ensure(same(plan.to, token), 'to')
  ensure(quantity(plan.value) === 0n, 'value')
  const expected = encodeFunctionData({
    abi: ERC20_ABI,
    functionName: 'transfer',
    args: [recipient, amount],
  })
  ensure(sameData(plan.data, expected), 'data')
  const request = toRequest(source, plan)
  planChecks.set(request, {
    kind: 'token',
    token: getAddress(token),
    decimals: plan.decimals,
    owner,
    amount,
  })
  return [request]
}

// Round up to the nearest token unit so a small quote never authorizes
// more slippage than requested. Older USDC-only replies rounded down.
const minimumOut = (expected: bigint, slippageBps: number, legacy: boolean) => {
  const scaled = expected * (BASIS_POINTS - BigInt(slippageBps))
  return (scaled + (legacy ? 0n : BASIS_POINTS - 1n)) / BASIS_POINTS
}

// Uniswap V3 on Avalanche C-Chain. Never take the quote target from a plan.
const QUOTER_V2 = '0xbe0F5544EC67e9B3b2D979aaA43f18Fd87E6257F'
const QUOTER_ABI = parseAbi([
  'function quoteExactInputSingle((address tokenIn, address tokenOut, uint256 amountIn, uint24 fee, uint160 sqrtPriceLimitX96) params) returns (uint256 amountOut, uint160 sqrtPriceX96After, uint32 initializedTicksCrossed, uint256 gasEstimate)',
])
const MAX_QUOTE_DRIFT_BPS = 25n
const SWAP_LIFETIME_SECONDS = 120
const NATIVE_RESERVE = 20_000_000_000_000_000n

// Fractional instructions refer to spendable funds. Check against the server's
// snapshot at display time and again against the wallet's own RPC before signing.
const relativeInput = (balance: bigint, native: boolean, shareBps: number) => {
  const spendable = native ? balance - NATIVE_RESERVE : balance
  if (
    !Number.isInteger(shareBps) ||
    shareBps <= 0 ||
    shareBps > 10000 ||
    spendable <= 0n
  )
    return 0n
  return (spendable * BigInt(shareBps)) / BASIS_POINTS
}

const verifySwap = (
  plan: AvalancheSwapPlan,
  owner: EvmAddress,
  intent: Extract<AvalanchePlanIntent, { kind: 'avalanche-swap' }>,
  source: RequestSource
): SignRequest[] => {
  // SwapRouter02 treats 1 and 2 as special recipient aliases.
  ensure(
    BigInt(owner) > 2n && !same(owner, AvalancheAddresses.swapRouter),
    'owner'
  )
  ensure(
    intent.tokenIn === plan.tokenIn &&
      intent.tokenOut === plan.tokenOut &&
      AVALANCHE_SWAP_OUTPUTS.includes(plan.tokenOut),
    'intentAsset'
  )
  ensure(
    plan.fee === undefined
      ? plan.tokenOut === 'USDC'
      : AVALANCHE_POOL_FEES.includes(plan.fee),
    'fee'
  )
  const fee = plan.fee ?? UNISWAP_POOL_FEE
  const output = TokenDictionary.avalanche[plan.tokenOut].id
  ensure(
    intent.slippageBps === plan.slippageBps &&
      Number.isInteger(plan.slippageBps) &&
      plan.slippageBps >= 0 &&
      plan.slippageBps <= 500,
    'intentSlippage'
  )
  ensure(Number.isSafeInteger(plan.deadline) && plan.deadline > 0, 'deadline')
  const amountIn = BigInt(plan.amountIn)
  const native = plan.tokenIn === 'AVAX'
  const intended =
    typeof intent.amount === 'bigint'
      ? intent.amount
      : relativeInput(BigInt(plan.balance), native, intent.amount.shareBps)
  ensure(intended === amountIn && amountIn > 0n, 'intentAmount')
  ensure(same(plan.to, AvalancheAddresses.swapRouter), 'to')
  const expectedOut = BigInt(plan.expectedOut)
  const minOut = BigInt(plan.minOut)
  ensure(
    minOut > 0n &&
      minOut ===
        minimumOut(expectedOut, plan.slippageBps, plan.fee === undefined),
    'minOut'
  )
  ensure(quantity(plan.value) === (native ? amountIn : 0n), 'value')
  const swap = encodeFunctionData({
    abi: SWAP_ROUTER_ABI,
    functionName: 'exactInputSingle',
    args: [
      {
        tokenIn: AvalancheAddresses.WAVAX,
        tokenOut: output,
        fee,
        recipient: owner,
        amountIn,
        amountOutMinimum: minOut,
        sqrtPriceLimitX96: 0n,
      },
    ],
  })
  const expected = encodeFunctionData({
    abi: SWAP_ROUTER_ABI,
    functionName: 'multicall',
    args: [BigInt(plan.deadline), [swap]],
  })
  ensure(sameData(plan.data, expected), 'data')
  const request = toRequest(Object.freeze({ ...source }), plan)
  Object.freeze(request.transaction)
  Object.freeze(request)
  planChecks.set(
    request,
    Object.freeze({
      kind: 'swap',
      native,
      output,
      fee,
      compareTiers: plan.fee !== undefined,
      shareBps:
        typeof intent.amount === 'bigint' ? null : intent.amount.shareBps,
      owner,
      amount: amountIn,
      expectedOut,
      minOut,
      slippageBps: plan.slippageBps,
      deadline: plan.deadline,
    })
  )
  return [request]
}

const aaveCall = (
  plan: AvalancheAavePlan,
  token: EvmAddress,
  owner: EvmAddress
) => {
  const amount = BigInt(plan.amount)
  if (plan.operation === 'supply')
    return encodeFunctionData({
      abi: AAVE_POOL_ABI,
      functionName: 'supply',
      args: [token, amount, owner, AAVE_REFERRAL_CODE],
    })
  if (plan.operation === 'withdraw')
    return encodeFunctionData({
      abi: AAVE_POOL_ABI,
      functionName: 'withdraw',
      args: [token, plan.withdrawAll ? maxUint256 : amount, owner],
    })
  if (plan.operation === 'borrow')
    return encodeFunctionData({
      abi: AAVE_POOL_ABI,
      functionName: 'borrow',
      args: [token, amount, AAVE_VARIABLE_RATE_MODE, AAVE_REFERRAL_CODE, owner],
    })
  return encodeFunctionData({
    abi: AAVE_POOL_ABI,
    functionName: 'repay',
    args: [token, amount, AAVE_VARIABLE_RATE_MODE, owner],
  })
}

const verifyApproval = (
  approval: AvalancheApproval,
  owner: EvmAddress,
  token: EvmAddress,
  amount: bigint
) => {
  ensureCommon(approval, owner)
  ensure(same(approval.to, token), 'approvalToken')
  ensure(same(approval.spender, AvalancheAddresses.aavePool), 'spender')
  ensure(BigInt(approval.amount) === amount, 'approvalAmount')
  const expected = encodeFunctionData({
    abi: ERC20_ABI,
    functionName: 'approve',
    args: [AvalancheAddresses.aavePool, amount],
  })
  ensure(sameData(approval.data, expected), 'approvalData')
}

const APPROVING_OPERATIONS: ReadonlySet<string> = new Set(['supply', 'repay'])

const verifyAave = (
  plan: AvalancheAavePlan,
  owner: EvmAddress,
  intent: Extract<AvalanchePlanIntent, { kind: 'avalanche-aave' }>,
  steps: readonly TransactionStep[],
  source: RequestSource
): SignRequest[] => {
  ensure(intent.operation === plan.operation, 'intentOperation')
  ensure(intent.asset === plan.asset, 'intentAsset')
  const amount = BigInt(plan.amount)
  ensure(amount > 0n && amount <= (1n << 128n) - 1n, 'intentAmount')
  if (intent.amount === 'all') {
    ensure(
      plan.withdrawAll === true &&
        plan.operation === 'withdraw' &&
        plan.amount === plan.balance,
      'withdrawAll'
    )
  } else {
    ensure(!plan.withdrawAll && intent.amount === amount, 'intentAmount')
  }
  if (plan.operation === 'withdraw') {
    ensure(
      plan.balanceKind === 'supplied' &&
        amount <= BigInt(plan.balance) &&
        plan.preflight === 'balance-and-risk-checked',
      'withdrawBalance'
    )
  }
  const pinned = PinnedTokens[plan.asset]
  ensure(plan.decimals === pinned.decimals, 'decimals')
  ensure(same(plan.token, pinned.id), 'token')
  ensure(same(plan.to, AvalancheAddresses.aavePool), 'to')
  ensure(quantity(plan.value) === 0n, 'value')
  const token = getAddress(pinned.id)
  ensure(sameData(plan.data, aaveCall(plan, token, owner)), 'data')
  const approving = APPROVING_OPERATIONS.has(plan.operation)
  ensure(approving || plan.approval === null, 'approval')
  ensure(approving || plan.approvalReset === null, 'approvalReset')
  ensure(steps.includes('approval') === (plan.approval !== null), 'steps')
  ensure(
    steps.includes('approvalReset') === (plan.approvalReset !== null),
    'steps'
  )
  ensure(
    steps[steps.length - 1] === 'plan' && new Set(steps).size === steps.length,
    'steps'
  )
  return steps.map((step) => {
    if (step === 'plan') {
      const request = toRequest({ ...source }, plan)
      return plan.operation === 'withdraw'
        ? bindWithdrawal(request, {
            owner,
            asset: plan.asset,
            amount,
            all: plan.withdrawAll === true,
          })
        : request
    }
    const approval = plan[step]
    ensure(approval !== null, 'steps')
    verifyApproval(approval, owner, token, step === 'approval' ? amount : 0n)
    return toRequest(source, approval)
  })
}

export const verifyAvalanchePlan = (
  plan: AvalanchePlan,
  owner: string,
  intent: AvalanchePlanIntent,
  steps: readonly TransactionStep[],
  source: RequestSource
): SignRequest[] => {
  ensure(isAddress(owner, { strict: false }), 'owner')
  const account = getAddress(owner)
  ensureCommon(plan, account)
  ensure(intent.kind === plan.kind, 'kind')
  if (plan.kind === 'avalanche-send' && intent.kind === 'avalanche-send') {
    ensure(steps.length === 1, 'steps')
    return verifySend(plan, account, intent, source)
  }
  if (plan.kind === 'avalanche-swap' && intent.kind === 'avalanche-swap') {
    ensure(steps.length === 1 && steps[0] === 'plan', 'steps')
    return verifySwap(plan, account, intent, source)
  }
  if (plan.kind === 'avalanche-aave' && intent.kind === 'avalanche-aave')
    return verifyAave(plan, account, intent, steps, source)
  throw new AvalanchePlanMismatchError('kind')
}

const hasCode = (code: string | undefined) =>
  code !== undefined && code !== '0x'

const tokenProblem = async (
  check: Extract<PlanCheck, { kind: 'token' }>,
  client: AvalancheClient
) => {
  const { token, decimals, owner, amount } = check
  if (!hasCode(await client.getCode({ address: token })))
    return 'planTokenMissing'
  const [actualDecimals, balance] = await Promise.all([
    client
      .readContract({
        address: token,
        abi: ERC20_ABI,
        functionName: 'decimals',
      })
      .catch(() => null),
    client
      .readContract({
        address: token,
        abi: ERC20_ABI,
        functionName: 'balanceOf',
        args: [owner],
      })
      .catch(() => null),
  ])
  if (actualDecimals !== decimals) return 'planDecimalsMismatch'
  if (balance === null || balance < amount) return 'planBalanceTooLow'
  return null
}

const currentDeadline = (deadline: number) => {
  const remaining = deadline - Math.floor(Date.now() / 1000)
  return remaining > 0 && remaining <= SWAP_LIFETIME_SECONDS
}

const withinQuoteDrift = (planned: bigint, current: bigint) => {
  const difference = planned > current ? planned - current : current - planned
  return (
    current > 0n && difference * BASIS_POINTS <= current * MAX_QUOTE_DRIFT_BPS
  )
}

type SwapCheck = Extract<PlanCheck, { kind: 'swap' }>

const MIN_SQRT_RATIO = 4295128739n
const MAX_SQRT_RATIO = 1461446703485210103287273052203988822378723970342n

const quoteTier = async (
  check: SwapCheck,
  client: AvalancheClient,
  fee: number
): Promise<bigint | null> => {
  const quote = await client
    .simulateContract({
      address: QUOTER_V2,
      abi: QUOTER_ABI,
      functionName: 'quoteExactInputSingle',
      args: [
        {
          tokenIn: AvalancheAddresses.WAVAX,
          tokenOut: check.output,
          amountIn: check.amount,
          fee,
          sqrtPriceLimitX96: 0n,
        },
      ],
      blockTag: 'latest',
    })
    .catch(() => null)
  if (!quote?.result || quote.result.length !== 4) return null
  const [amount, sqrtAfter, ticks, gas] = quote.result
  // At the router's price limit the pool may spend just part of the input.
  // Token ordering sets the limit direction, including bridged outputs.
  const zeroForOne = BigInt(AvalancheAddresses.WAVAX) < BigInt(check.output)
  if (
    typeof amount !== 'bigint' ||
    amount <= 0n ||
    typeof sqrtAfter !== 'bigint' ||
    sqrtAfter <= MIN_SQRT_RATIO ||
    sqrtAfter >= MAX_SQRT_RATIO ||
    (zeroForOne
      ? sqrtAfter === MIN_SQRT_RATIO + 1n
      : sqrtAfter === MAX_SQRT_RATIO - 1n) ||
    !Number.isInteger(ticks) ||
    ticks < 0 ||
    ticks > 0xffffffff ||
    typeof gas !== 'bigint' ||
    gas <= 0n
  )
    return null
  return amount
}

const checkRelativeBalance = async (
  check: SwapCheck,
  client: AvalancheClient
) => {
  if (check.shareBps === null) return true
  const balance = await (
    check.native
      ? client.getBalance({ address: check.owner, blockTag: 'latest' })
      : client.readContract({
          address: AvalancheAddresses.WAVAX,
          abi: ERC20_ABI,
          functionName: 'balanceOf',
          args: [check.owner],
          blockTag: 'latest',
        })
  ).catch(() => null)
  return (
    typeof balance === 'bigint' &&
    relativeInput(balance, check.native, check.shareBps) === check.amount
  )
}

const swapProblem = async (
  check: SwapCheck,
  client: AvalancheClient
): Promise<string | null> => {
  if (!currentDeadline(check.deadline)) return 'planQuoteExpired'
  const tiers = check.compareTiers ? AVALANCHE_POOL_FEES : [check.fee]
  const [matchesBalance, quotes] = await Promise.all([
    checkRelativeBalance(check, client),
    Promise.all(tiers.map((fee) => quoteTier(check, client, fee))),
  ])
  if (!matchesBalance) return 'planSwapBalanceChanged'
  const amount = quotes[tiers.findIndex((fee) => fee === check.fee)]
  if (!amount) return 'planQuoteUnavailable'
  if (
    quotes.some(
      (other) =>
        other !== null && other > amount && !withinQuoteDrift(amount, other)
    ) ||
    amount < check.minOut ||
    !withinQuoteDrift(check.expectedOut, amount) ||
    !withinQuoteDrift(
      check.minOut,
      minimumOut(amount, check.slippageBps, !check.compareTiers)
    )
  )
    return 'planQuoteMismatch'
  if (check.native)
    return currentDeadline(check.deadline) ? null : 'planQuoteExpired'
  const allowance = await client
    .readContract({
      address: AvalancheAddresses.WAVAX,
      abi: ERC20_ABI,
      functionName: 'allowance',
      args: [check.owner, AvalancheAddresses.swapRouter],
    })
    .catch(() => null)
  if (!currentDeadline(check.deadline)) return 'planQuoteExpired'
  return typeof allowance === 'bigint' && allowance >= check.amount
    ? null
    : 'planAllowanceMissing'
}

export const checkAvalanchePlan = async (
  request: SignRequest,
  client: AvalancheClient,
  owner: EvmAddress
): Promise<string | null> => {
  const check = planChecks.get(request)
  if (!check) {
    // A copied agent request lost its verification metadata. Fail closed.
    if (
      request.kind === 'evm.transaction' &&
      request.source.type === 'agent' &&
      same(request.transaction.to, AvalancheAddresses.swapRouter)
    )
      return 'planQuoteUnavailable'
    return withdrawalProblem(request, client, owner)
  }
  if (check.kind === 'nativeRecipient')
    return hasCode(await client.getCode({ address: check.recipient }))
      ? 'planRecipientContract'
      : null
  if (check.kind === 'token') return tokenProblem(check, client)
  if (!owner || !same(owner, check.owner)) return 'swapToAnotherAccount'
  return swapProblem(check, client)
}
