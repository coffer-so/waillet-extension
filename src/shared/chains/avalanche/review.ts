import { hexToBigInt, isAddress, isAddressEqual, isHex } from 'viem'
import type { Hex } from 'viem'

import { AvalancheAddresses } from '@/shared/constants/tokens'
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
  AVAX_TOKEN,
  KNOWN_CONTRACTS,
  UNLIMITED_APPROVAL_FLOOR,
} from './constants'
import { decodeCall } from './decode'
import { reviewStamps } from './stamps'
import { findPinnedToken, resolveToken } from './tokenMetadata'
import { parseEvmTypedData } from './typedData'
import type { EvmTypedData } from './typedData'
import type { DecodedCall, PoolCall, TokenCall } from './types'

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

const withdrawReason = (foreign: boolean, withdrawAll: boolean) => {
  if (foreign) return 'withdrawToAnotherAccount'
  if (withdrawAll) return 'withdrawAll'
  return null
}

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
  if (call.kind === 'aave.supply') {
    const foreign = !isAddressEqual(call.onBehalfOf, owner)
    return {
      effects: [{ type: 'balance', token, delta: -call.amount }],
      warnings: foreign ? ['unknownContract'] : [],
      counterparty,
      undeterminedReason: foreign ? 'supplyForAnotherAccount' : null,
    }
  }
  const foreign = !isAddressEqual(call.to, owner)
  const withdrawAll = call.amount >= UNLIMITED_APPROVAL_FLOOR
  return {
    effects: withdrawAll
      ? []
      : [{ type: 'balance', token, delta: call.amount }],
    warnings: foreign ? ['unknownContract'] : [],
    counterparty,
    undeterminedReason: withdrawReason(foreign, withdrawAll),
  }
}

const assessDecoded = (call: DecodedCall, owner: EvmAddress) =>
  'contract' in call
    ? assessTokenCall(call, owner)
    : Promise.resolve(assessPoolCall(call, owner))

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
    const assessment = await assessDecoded(decoded, owner)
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
  const [assessment, callable, balance, nonce, fees] = await Promise.all([
    assessTransaction(transaction, value, owner),
    succeeds(() => client.call(call)),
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
  if (balance < value + fee) warnings.push('insufficientGas')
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

export const reviewEvmRequest = async (
  request: SignRequest,
  owner: string
): Promise<Review> => {
  reviewStamps.delete(request)
  if (!isAddress(owner)) throw new Error('Invalid owner')
  if (request.kind === 'evm.transaction')
    return reviewTransaction(request, request.transaction, owner)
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
