import {
  encodeFunctionData,
  getAddress,
  hexToBigInt,
  isAddress,
  isAddressEqual,
  zeroAddress,
} from 'viem'
import type { Hex } from 'viem'

import { AVALANCHE_CHAIN_ID } from '@/shared/config/chains'
import { AvalancheAddresses, TokenDictionary } from '@/shared/constants/tokens'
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
      amount: bigint
      slippageBps: number
    }
  | {
      kind: 'avalanche-aave'
      operation: AvalancheAavePlan['operation']
      asset: AvalancheAavePlan['asset']
      amount: bigint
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
      kind: 'routerAllowance'
      token: EvmAddress
      owner: EvmAddress
      amount: bigint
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
): SignRequest => ({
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

const minimumOut = (expected: bigint, slippageBps: number) =>
  (expected * (BASIS_POINTS - BigInt(slippageBps))) / BASIS_POINTS

const verifySwap = (
  plan: AvalancheSwapPlan,
  owner: EvmAddress,
  intent: Extract<AvalanchePlanIntent, { kind: 'avalanche-swap' }>,
  source: RequestSource
): SignRequest[] => {
  ensure(intent.tokenIn === plan.tokenIn, 'intentAsset')
  ensure(intent.slippageBps === plan.slippageBps, 'intentSlippage')
  const amountIn = BigInt(plan.amountIn)
  ensure(intent.amount === amountIn, 'intentAmount')
  ensure(same(plan.to, AvalancheAddresses.swapRouter), 'to')
  const minOut = BigInt(plan.minOut)
  ensure(
    minOut === minimumOut(BigInt(plan.expectedOut), plan.slippageBps),
    'minOut'
  )
  const native = plan.tokenIn === 'AVAX'
  ensure(quantity(plan.value) === (native ? amountIn : 0n), 'value')
  const swap = encodeFunctionData({
    abi: SWAP_ROUTER_ABI,
    functionName: 'exactInputSingle',
    args: [
      {
        tokenIn: AvalancheAddresses.WAVAX,
        tokenOut: AvalancheAddresses.USDC,
        fee: UNISWAP_POOL_FEE,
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
  const request = toRequest(source, plan)
  if (!native)
    planChecks.set(request, {
      kind: 'routerAllowance',
      token: AvalancheAddresses.WAVAX,
      owner,
      amount: amountIn,
    })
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
      args: [token, amount, owner],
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
  ensure(intent.amount === amount, 'intentAmount')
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
  ensure(steps[steps.length - 1] === 'plan', 'steps')
  return steps.map((step) => {
    if (step === 'plan') return toRequest(source, plan)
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
    ensure(steps.length === 1, 'steps')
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

export const checkAvalanchePlan = async (
  request: SignRequest,
  client: AvalancheClient
): Promise<string | null> => {
  const check = planChecks.get(request)
  if (!check) return null
  if (check.kind === 'nativeRecipient')
    return hasCode(await client.getCode({ address: check.recipient }))
      ? 'planRecipientContract'
      : null
  if (check.kind === 'token') return tokenProblem(check, client)
  const allowance = await client
    .readContract({
      address: check.token,
      abi: ERC20_ABI,
      functionName: 'allowance',
      args: [check.owner, AvalancheAddresses.swapRouter],
    })
    .catch(() => null)
  return allowance !== null && allowance >= check.amount
    ? null
    : 'planAllowanceMissing'
}
