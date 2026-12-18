import { isAddressEqual, maxUint256, parseAbi } from 'viem'

import { AvalancheAddresses, TokenDictionary } from '@/shared/constants/tokens'
import type { EvmAddress } from '@/shared/types/chain'
import type { Effect, SignRequest } from '@/shared/types/review'

import type { AvalancheClient } from './client'
import {
  AAVE_POOL_ABI,
  AaveATokens,
  BASIS_POINTS,
  ERC20_ABI,
} from './constants'

// Pinned to AaveV3Avalanche in the Aave address book, independent of chat.
const ORACLE = '0xEBd36016B3eD09D4693Ed4251c67Bd858c3c7C9C'
const RISK_ABI = parseAbi([
  'function getUserAccountData(address user) view returns (uint256,uint256,uint256,uint256,uint256,uint256)',
  'function getAssetPrice(address asset) view returns (uint256)',
])

type Withdrawal = {
  owner: EvmAddress
  asset: keyof typeof AaveATokens
  amount: bigint
  all: boolean
}

const checks = new WeakMap<SignRequest, Readonly<Withdrawal>>()

export const bindWithdrawal = (
  request: SignRequest,
  withdrawal: Withdrawal
) => {
  if (request.kind !== 'evm.transaction')
    throw new Error('Invalid Aave request')
  Object.freeze(request.transaction)
  Object.freeze(request.source)
  Object.freeze(request)
  checks.set(request, Object.freeze(withdrawal))
  return request
}

export const withdrawalEffects = (request: SignRequest): Effect[] | null => {
  const check = checks.get(request)
  if (!check) return null
  const { asset, amount, all } = check
  const token = TokenDictionary.avalanche[asset]
  const receipt = { ...token, id: AaveATokens[asset], symbol: `aAva${asset}` }
  return [
    { type: 'balance', token, delta: amount, ...(all && { all: true }) },
    {
      type: 'balance',
      token: receipt,
      delta: -amount,
      ...(all && { all: true }),
    },
  ]
}

// For a full withdrawal, tolerate only accrued interest up to 1 basis point.
// An inbound deposit or outgoing transfer requires a new plan.
export const matchesWithdrawal = (request: SignRequest, raw: bigint) => {
  const check = checks.get(request)
  if (!check) return false
  return (
    raw >= check.amount &&
    raw - check.amount <= (check.all ? check.amount / BASIS_POINTS : 0n)
  )
}

// Review and execution each perform their own fresh block-pinned checks.
// A reverted or undecodable call never advances the signing flow.
export const withdrawalProblem = async (
  request: SignRequest,
  client: AvalancheClient,
  owner?: EvmAddress
): Promise<string | null> => {
  const check = checks.get(request)
  if (!check) {
    if (
      request.kind === 'evm.transaction' &&
      request.source.type === 'agent' &&
      isAddressEqual(request.transaction.to, AvalancheAddresses.aavePool) &&
      request.transaction.data?.toLowerCase().startsWith('0x69328dec')
    )
      return 'planWithdrawalChanged'
    return null
  }
  if (!owner || !isAddressEqual(owner, check.owner))
    return 'planWithdrawalChanged'
  const token = TokenDictionary.avalanche[check.asset]
  try {
    const blockNumber = await client.getBlockNumber({ cacheTime: 0 })
    const [balance, account, price, simulation] = await Promise.all([
      client.readContract({
        address: AaveATokens[check.asset],
        abi: ERC20_ABI,
        functionName: 'balanceOf',
        args: [owner],
        blockNumber,
      }),
      client.readContract({
        address: AvalancheAddresses.aavePool,
        abi: RISK_ABI,
        functionName: 'getUserAccountData',
        args: [owner],
        blockNumber,
      }),
      client.readContract({
        address: ORACLE,
        abi: RISK_ABI,
        functionName: 'getAssetPrice',
        args: [token.id],
        blockNumber,
      }),
      client.simulateContract({
        address: AvalancheAddresses.aavePool,
        abi: AAVE_POOL_ABI,
        functionName: 'withdraw',
        args: [token.id, check.all ? maxUint256 : check.amount, owner],
        account: owner,
        blockNumber,
      }),
    ])
    if (balance < check.amount) return 'planBalanceTooLow'
    if (
      (check.all && balance !== simulation.result) ||
      !matchesWithdrawal(request, simulation.result)
    )
      return 'planWithdrawalChanged'
    const [collateral, debt, , threshold] = account
    if (price <= 0n || threshold > BASIS_POINTS)
      return 'planWithdrawalUnavailable'
    if (debt > 0n) {
      // Mirror the backend's conservative floor of 1.2, rounded against us.
      const unit = 10n ** BigInt(token.decimals)
      const value = (simulation.result * price + unit - 1n) / unit
      const remaining = (collateral * threshold) / BASIS_POINTS - value
      if (remaining * 10n < debt * 12n) return 'planWithdrawalRisk'
    }
    return null
  } catch {
    return 'planWithdrawalUnavailable'
  }
}
