import {
  decodeFunctionResult,
  hexToBigInt,
  isAddress,
  isAddressEqual,
  isHex,
} from 'viem'
import type { Hex } from 'viem'

import { AvalancheAddresses, TokenDictionary } from '@/shared/constants/tokens'
import type { EvmAddress, TokenRef } from '@/shared/types/chain'
import type {
  Effect,
  EvmTransactionRequest,
  Review,
  SignRequest,
  WarningCode,
} from '@/shared/types/review'

import { assertAvalancheMainnet, getAvalancheClient } from './client'
import type { AvalancheClient } from './client'
import {
  AAVE_POOL_ABI,
  AVAX_TOKEN,
  KNOWN_CONTRACTS,
  UNLIMITED_APPROVAL_FLOOR,
} from './constants'
import { decodeCall } from './decode'
import { checkAvalanchePlan } from './plans'
import { reviewStamps } from './stamps'
import { findPinnedToken, resolveToken } from './tokenMetadata'
import { parseEvmTypedData } from './typedData'
import type { EvmTypedData } from './typedData'
import type { DecodedCall, PoolCall, SwapCall, TokenCall } from './types'
import { checkedLocalMint, POSITION_MANAGER_ABI } from './uniswapLiquidity'
import { matchesWithdrawal, withdrawalEffects } from './withdrawal'

type Assessment = {
  effects: Effect[]
  warnings: WarningCode[]
  counterparty: string | null
  undeterminedReason: string | null
}

const approvalAmount = (amount: bigint) =>
  amount >= UNLIMITED_APPROVAL_FLOOR ? 'unlimited' : amount

const isOptionalQuantity = (value: string | undefined) =>
  value === undefined || isHex(value, { strict: true })

const parseQuantity = (value: unknown) => {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  try {
    return BigInt(value)
  } catch {
    return null
  }
}

const estimateReviewGas = async (
  call: Parameters<AvalancheClient['estimateGas']>[0],
  gas: string | undefined
) => {
  if (gas) return hexToBigInt(gas as Hex)
  return getAvalancheClient()
    .estimateGas(call)
    .catch(() => null)
}

const ownDelta = (
  call: Extract<TokenCall, { kind: 'erc20.transferFrom' }>,
  owner: EvmAddress
) =>
  (isAddressEqual(call.to, owner) ? call.amount : 0n) -
  (isAddressEqual(call.from, owner) ? call.amount : 0n)

const tokenCallOutcome = (
  call: TokenCall,
  token: TokenRef,
  owner: EvmAddress
): Pick<Assessment, 'effects' | 'warnings' | 'counterparty'> => {
  if (call.kind === 'erc20.approve') {
    const amount = approvalAmount(call.amount)
    return {
      effects: [{ type: 'approval', token, spender: call.spender, amount }],
      warnings: amount === 'unlimited' ? ['unlimitedApproval'] : [],
      counterparty: call.spender,
    }
  }
  if (call.kind === 'nft.setApprovalForAll')
    return {
      effects: call.approved
        ? [
            {
              type: 'approval',
              token,
              spender: call.operator,
              amount: 'unlimited',
            },
          ]
        : [],
      warnings: call.approved ? ['unlimitedApproval'] : [],
      counterparty: call.operator,
    }
  const delta =
    call.kind === 'erc20.transfer' ? -call.amount : ownDelta(call, owner)
  return {
    effects: delta === 0n ? [] : [{ type: 'balance', token, delta }],
    warnings: [],
    counterparty: call.to,
  }
}

const assessTokenCall = async (
  call: TokenCall,
  owner: EvmAddress
): Promise<Assessment> => {
  const pinned = findPinnedToken(call.contract) !== null
  const outcome = tokenCallOutcome(
    call,
    await resolveToken(call.contract),
    owner
  )
  return {
    ...outcome,
    warnings: pinned
      ? outcome.warnings
      : [...outcome.warnings, 'unknownContract'],
    undeterminedReason: null,
  }
}

const poolAccountReason = (call: PoolCall, owner: EvmAddress) => {
  if (call.kind === 'aave.supply')
    return isAddressEqual(call.onBehalfOf, owner)
      ? null
      : 'supplyForAnotherAccount'
  if (call.kind === 'aave.withdraw')
    return isAddressEqual(call.to, owner) ? null : 'withdrawToAnotherAccount'
  return isAddressEqual(call.onBehalfOf, owner) ? null : 'debtOfAnotherAccount'
}

const poolDelta = (call: PoolCall) => {
  if (call.kind === 'aave.supply' || call.kind === 'aave.repay')
    return -call.amount
  return call.amount
}

const assessPoolCall = (call: PoolCall, owner: EvmAddress): Assessment => {
  const token = findPinnedToken(call.asset)
  const counterparty = AvalancheAddresses.aavePool
  if (!token)
    return {
      effects: [],
      warnings: ['unknownContract'],
      counterparty,
      undeterminedReason: 'unknownAsset',
    }
  const accountReason = poolAccountReason(call, owner)
  const unbounded = call.amount >= UNLIMITED_APPROVAL_FLOOR
  const boundReason =
    unbounded && call.kind === 'aave.withdraw' ? 'withdrawAll' : null
  return {
    effects: unbounded
      ? []
      : [{ type: 'balance', token, delta: poolDelta(call) }],
    warnings: accountReason ? ['unknownContract'] : [],
    counterparty,
    undeterminedReason: accountReason ?? boundReason,
  }
}

const assessSwapCall = (call: SwapCall, owner: EvmAddress): Assessment => {
  const tokenIn = findPinnedToken(call.tokenIn)
  const tokenOut = findPinnedToken(call.tokenOut)
  const counterparty = AvalancheAddresses.swapRouter
  if (!tokenIn || !tokenOut)
    return {
      effects: [],
      warnings: ['unknownContract'],
      counterparty,
      undeterminedReason: 'unknownAsset',
    }
  const foreign = !isAddressEqual(call.recipient, owner)
  return {
    effects: [
      { type: 'balance', token: tokenOut, delta: call.amountOutMinimum },
    ],
    warnings: foreign ? ['unknownContract'] : [],
    counterparty,
    undeterminedReason: foreign ? 'swapToAnotherAccount' : null,
  }
}

const wrappedInputEffect = (call: SwapCall, value: bigint): Effect[] => {
  const token = findPinnedToken(call.tokenIn)
  if (!token || value > 0n) return []
  return [{ type: 'balance', token, delta: -call.amountIn }]
}

const assessDecoded = async (
  call: DecodedCall,
  owner: EvmAddress,
  value: bigint
): Promise<Assessment> => {
  if ('contract' in call) return assessTokenCall(call, owner)
  if (call.kind === 'uniswap.exactInputSingle') {
    const assessment = assessSwapCall(call, owner)
    return {
      ...assessment,
      effects: [...wrappedInputEffect(call, value), ...assessment.effects],
    }
  }
  return assessPoolCall(call, owner)
}

const assessTransaction = async (
  transaction: EvmTransactionRequest,
  value: bigint,
  owner: EvmAddress
): Promise<Assessment> => {
  const { to, data } = transaction
  const native: Effect[] =
    value > 0n ? [{ type: 'balance', token: AVAX_TOKEN, delta: -value }] : []
  const known = KNOWN_CONTRACTS.some((address) => isAddressEqual(address, to))
  if (data && data !== '0x') {
    const decoded = decodeCall(to, data)
    if (!decoded)
      return {
        effects: native,
        warnings: ['unknownContract'],
        counterparty: to,
        undeterminedReason: known ? 'unknownFunction' : 'unknownContract',
      }
    const assessment = await assessDecoded(decoded, owner, value)
    return { ...assessment, effects: [...native, ...assessment.effects] }
  }
  const code = known
    ? null
    : await getAvalancheClient().getCode({ address: to })
  const contract = code !== undefined && code !== null && code !== '0x'
  return {
    effects: native,
    warnings: contract ? ['unknownContract'] : [],
    counterparty: to,
    undeterminedReason: contract ? 'unknownContract' : null,
  }
}

const succeeds = async (run: () => Promise<unknown>) => {
  try {
    await run()
    return true
  } catch {
    return false
  }
}

const reviewTransaction = async (
  request: SignRequest,
  transaction: EvmTransactionRequest,
  owner: EvmAddress
): Promise<Review> => {
  const client = getAvalancheClient()
  await assertAvalancheMainnet(client)
  const { to, data } = transaction
  if (!isAddress(to)) throw new Error('Invalid recipient')
  if (data !== undefined && !isHex(data)) throw new Error('Invalid call data')
  if (
    !isOptionalQuantity(transaction.value) ||
    !isOptionalQuantity(transaction.gas)
  )
    throw new Error('Invalid quantity')
  const value = transaction.value ? hexToBigInt(transaction.value as Hex) : 0n
  const call = { account: owner, to, data, value }
  const mint = checkedLocalMint(request, owner)
  if (typeof mint === 'string') return refusePlan(request, mint)
  const deposit: Assessment | undefined = mint && {
    effects: [
      {
        type: 'balance',
        token: TokenDictionary.avalanche.WAVAX,
        delta: -mint.amount0Desired,
      },
      {
        type: 'balance',
        token: TokenDictionary.avalanche.USDC,
        delta: -mint.amount1Desired,
      },
    ],
    warnings: [],
    counterparty: to,
    undeterminedReason: null,
  }
  const effects = withdrawalEffects(request)
  const withdrawal: Assessment | null = effects && {
    effects,
    warnings: [],
    counterparty: to,
    undeterminedReason: null,
  }
  const [assessment, callable, balance, nonce, fees] = await Promise.all([
    withdrawal ?? deposit ?? assessTransaction(transaction, value, owner),
    succeeds(async () => {
      const result = await client.call(call)
      if (withdrawal) {
        if (
          !result.data ||
          !matchesWithdrawal(
            request,
            decodeFunctionResult({
              abi: AAVE_POOL_ABI,
              functionName: 'withdraw',
              data: result.data,
            })
          )
        )
          throw new Error('Aave withdrawal changed')
        return
      }
      if (!mint) return
      if (!result.data) throw new Error('Empty mint result')
      const [, liquidity, a, b] = decodeFunctionResult({
        abi: POSITION_MANAGER_ABI,
        functionName: 'mint',
        data: result.data,
      })
      if (
        liquidity === 0n ||
        a < mint.amount0Min ||
        a > mint.amount0Desired ||
        b < mint.amount1Min ||
        b > mint.amount1Desired
      )
        throw new Error('Mint outside deposit limits')
    }),
    client.getBalance({ address: owner }),
    client.getTransactionCount({ address: owner, blockTag: 'pending' }),
    client.estimateFeesPerGas(),
  ])
  const reviewedAt = Date.now()
  const gas = callable ? await estimateReviewGas(call, transaction.gas) : null
  const warnings = [...assessment.warnings]
  const base = {
    request,
    effects: assessment.effects,
    counterparty: assessment.counterparty,
    reviewedAt,
  }
  if (gas === null)
    return {
      ...base,
      status: 'wouldFail',
      warnings: [...warnings, 'wouldFail'],
      fee: null,
      undeterminedReason: assessment.undeterminedReason,
    }
  const fee = gas * fees.maxFeePerGas
  if (balance < value + fee) {
    warnings.push('insufficientGas')
    if (
      request.source.type === 'agent' &&
      (withdrawal !== null || isAddressEqual(to, AvalancheAddresses.swapRouter))
    )
      return {
        ...base,
        status: 'wouldFail',
        warnings,
        fee: { ...AVAX_TOKEN, raw: fee },
        undeterminedReason: 'planBalanceTooLow',
      }
  }
  if (mint && checkedLocalMint(request, owner) !== mint)
    return refusePlan(request, 'planQuoteExpired')
  reviewStamps.set(request, {
    kind: 'transaction',
    owner,
    reviewedAt,
    nonce,
    gas,
    maxFeePerGas: fees.maxFeePerGas,
    maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
  })
  return {
    ...base,
    status: assessment.undeterminedReason ? 'undetermined' : 'ok',
    warnings,
    fee: { ...AVAX_TOKEN, raw: fee },
    undeterminedReason: assessment.undeterminedReason,
  }
}

const assessTypedData = (typedData: EvmTypedData): Assessment => {
  const { primaryType, domain, message } = typedData
  const none: Assessment = {
    effects: [],
    warnings: [],
    counterparty: null,
    undeterminedReason: null,
  }
  if (!primaryType.startsWith('Permit')) return none
  const token = domain.verifyingContract
    ? findPinnedToken(domain.verifyingContract)
    : null
  const { spender, value } = message
  const amount = parseQuantity(value)
  if (
    primaryType !== 'Permit' ||
    !token ||
    typeof spender !== 'string' ||
    !isAddress(spender) ||
    amount === null
  )
    return { ...none, warnings: ['permitSignature'] }
  const approval = approvalAmount(amount)
  return {
    ...none,
    effects: [{ type: 'approval', token, spender, amount: approval }],
    warnings:
      approval === 'unlimited'
        ? ['permitSignature', 'unlimitedApproval']
        : ['permitSignature'],
  }
}

const reviewMessage = (
  request: SignRequest,
  owner: EvmAddress,
  assessment: Assessment
): Review => {
  const reviewedAt = Date.now()
  reviewStamps.set(request, { kind: 'message', owner, reviewedAt })
  return {
    request,
    status: 'ok',
    effects: assessment.effects,
    warnings: assessment.warnings,
    fee: null,
    counterparty: request.source.type === 'dapp' ? request.source.origin : null,
    undeterminedReason: null,
    reviewedAt,
  }
}

const refusePlan = (request: SignRequest, reason: string): Review => ({
  request,
  status: 'wouldFail',
  effects: [],
  warnings: [],
  fee: null,
  counterparty: null,
  undeterminedReason: reason,
  reviewedAt: Date.now(),
})

export const reviewEvmRequest = async (
  request: SignRequest,
  owner: string
): Promise<Review> => {
  reviewStamps.delete(request)
  if (!isAddress(owner)) throw new Error('Invalid owner')
  const mint = checkedLocalMint(request, owner)
  if (typeof mint === 'string') return refusePlan(request, mint)
  if (mint && request.kind === 'evm.transaction') {
    Object.freeze(request.transaction)
    Object.freeze(request)
  }
  if (request.kind === 'evm.transaction') {
    const client = getAvalancheClient()
    await assertAvalancheMainnet(client)
    const problem = await checkAvalanchePlan(request, client, owner)
    if (problem) return refusePlan(request, problem)
    return reviewTransaction(request, request.transaction, owner)
  }
  if (request.kind === 'evm.typedData')
    return reviewMessage(
      request,
      owner,
      assessTypedData(parseEvmTypedData(request.typedData))
    )
  if (request.kind === 'evm.personalSign') {
    if (!isHex(request.message)) throw new Error('Invalid message')
    return reviewMessage(request, owner, {
      effects: [],
      warnings: [],
      counterparty: null,
      undeterminedReason: null,
    })
  }
  throw new Error('Unsupported request')
}
