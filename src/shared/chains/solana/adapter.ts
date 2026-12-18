import { VersionedMessage, VersionedTransaction } from '@solana/web3.js'
import bs58 from 'bs58'

import { ChainNotAllowedError, StaleReviewError } from '@/shared/lib/errors'
import { assertUnlocked } from '@/shared/lib/session/assertUnlocked'
import type { DerivedKeys } from '@/shared/types/chain'
import {
  REVIEW_TTL_MS,
  type ChainAdapter,
  type ExecuteResult,
  type Review,
  type SignRequest,
  type SolanaSignInInput,
} from '@/shared/types/review'

import { getSolanaBalances } from './balances'
import { buildCofferSwap } from './cofferSwap'
import { confirmSolanaSignature } from './confirm'
import { fromBase64, toBase64 } from './encoding'
import { reviewSolanaTransaction } from './review'
import { assertMainnet, getConnection } from './rpc'
import { assertSigner, signSolanaMessage, signSolanaTransaction } from './sign'
import { buildSignInMessage } from './signInMessage'
import { submitSolanaTransaction } from './submit'
import {
  checkTransferPlanAccounts,
  getPlanLastValidBlockHeight,
} from './transferPlan'
import type { ReviewStamp } from './types'

type TransactionRequest = Extract<SignRequest, { kind: 'solana.transaction' }>

const SIGN_IN_CHAINS: ReadonlySet<string> = new Set([
  'mainnet',
  'solana:mainnet',
])

const stamps = new WeakMap<SignRequest, ReviewStamp>()

const counterpartyOf = (request: SignRequest) =>
  request.source.type === 'dapp' ? request.source.origin : null

const isStale = (stamp: ReviewStamp) =>
  Date.now() - stamp.reviewedAt > REVIEW_TTL_MS

const takeStamp = (request: SignRequest) => {
  const stamp = stamps.get(request)
  stamps.delete(request)
  if (!stamp || isStale(stamp)) {
    throw new StaleReviewError()
  }
  return stamp
}

const isTransactionMessage = (bytes: Uint8Array) => {
  try {
    const encoded = VersionedMessage.deserialize(bytes).serialize()
    return (
      encoded.length === bytes.length &&
      encoded.every((byte, index) => byte === bytes[index])
    )
  } catch {
    return false
  }
}

const originHost = (origin: string) => {
  try {
    return new URL(origin).host
  } catch {
    return null
  }
}

const signInProblem = (
  request: SignRequest,
  input: SolanaSignInInput,
  address: string
) => {
  if (input.address && input.address !== address) {
    return 'signInAddressMismatch'
  }
  if (!input.domain) {
    return 'signInDomainMissing'
  }
  if (
    request.source.type === 'dapp' &&
    originHost(request.source.origin) !== input.domain
  ) {
    return 'signInDomainMismatch'
  }
  if (input.chainId && !SIGN_IN_CHAINS.has(input.chainId)) {
    return 'signInChainNotAllowed'
  }
  return null
}

const messageProblem = (request: SignRequest, address: string) => {
  if (request.kind === 'solana.message') {
    return isTransactionMessage(fromBase64(request.message))
      ? 'messageIsTransaction'
      : null
  }
  if (request.kind === 'solana.signIn') {
    return signInProblem(request, request.input, address)
  }
  return 'unsupportedRequest'
}

const reviewMessage = (
  request: SignRequest,
  owner: string,
  reviewedAt: number
): Review => {
  const problem = messageProblem(request, owner)
  stamps.delete(request)
  if (!problem) {
    stamps.set(request, {
      reviewedAt,
      blockhash: null,
      lastValidBlockHeight: null,
    })
  }
  return {
    request,
    status: problem ? 'wouldFail' : 'ok',
    effects: [],
    warnings: [],
    fee: null,
    counterparty: counterpartyOf(request),
    undeterminedReason: problem,
    reviewedAt,
  }
}

const refusePlan = (
  request: TransactionRequest,
  reason: string,
  reviewedAt: number
): Review => ({
  request,
  status: 'wouldFail',
  effects: [],
  warnings: [],
  fee: null,
  counterparty: counterpartyOf(request),
  undeterminedReason: reason,
  reviewedAt,
})

const reviewTransaction = async (
  request: TransactionRequest,
  owner: string,
  reviewedAt: number
): Promise<Review> => {
  stamps.delete(request)
  const connection = getConnection()
  await assertMainnet(connection)
  const planProblem = await checkTransferPlanAccounts(request, connection)
  if (planProblem) return refusePlan(request, planProblem, reviewedAt)
  const { blockhash, counterparty, ...review } = await reviewSolanaTransaction(
    request.transaction,
    owner,
    connection
  )
  stamps.delete(request)
  if (review.status !== 'wouldFail') {
    stamps.set(request, {
      reviewedAt,
      blockhash,
      lastValidBlockHeight: getPlanLastValidBlockHeight(request),
    })
  }
  return {
    ...review,
    request,
    counterparty: counterparty ?? counterpartyOf(request),
    reviewedAt,
  }
}

const assertChainState = async (
  transaction: VersionedTransaction,
  stamp: ReviewStamp
) => {
  const { recentBlockhash } = transaction.message
  if (recentBlockhash !== stamp.blockhash) {
    throw new StaleReviewError()
  }
  const connection = getConnection()
  await assertMainnet(connection)
  const { value: valid } = await connection.isBlockhashValid(recentBlockhash, {
    commitment: 'confirmed',
  })
  if (!valid) {
    throw new StaleReviewError()
  }
  if (stamp.lastValidBlockHeight !== null) {
    const height = await connection.getBlockHeight('confirmed')
    if (height > stamp.lastValidBlockHeight) {
      throw new StaleReviewError()
    }
  }
  if (isStale(stamp)) {
    throw new StaleReviewError()
  }
  return connection
}

const executeTransaction = async (
  request: TransactionRequest,
  keys: DerivedKeys,
  stamp: ReviewStamp
): Promise<ExecuteResult> => {
  const { address, secretKey } = keys.solana
  const transaction = VersionedTransaction.deserialize(
    fromBase64(request.transaction)
  )
  if (transaction.message.staticAccountKeys[0]?.toBase58() !== address) {
    throw new Error('Fee payer is not the wallet address')
  }
  assertSigner(secretKey, address)
  const connection = await assertChainState(transaction, stamp)
  await assertUnlocked()
  signSolanaTransaction(transaction, secretKey)
  const raw = transaction.serialize()
  if (!request.submit) {
    return { kind: 'solana.signed', signedTransaction: toBase64(raw) }
  }
  const [feePayerSignature] = transaction.signatures
  if (!feePayerSignature) {
    throw new Error('Transaction has no fee payer signature')
  }
  const signature = bs58.encode(feePayerSignature)
  return {
    kind: 'solana.submitted',
    signature: await submitSolanaTransaction(connection, raw, signature),
  }
}

const messageBytes = (request: SignRequest, address: string) => {
  if (request.kind === 'solana.signIn') {
    return new TextEncoder().encode(buildSignInMessage(request.input, address))
  }
  if (request.kind === 'solana.message') {
    return fromBase64(request.message)
  }
  throw new Error('Unsupported request')
}

const executeMessage = async (
  request: SignRequest,
  keys: DerivedKeys,
  stamp: ReviewStamp
): Promise<ExecuteResult> => {
  const { address, secretKey } = keys.solana
  const problem = messageProblem(request, address)
  if (problem === 'signInChainNotAllowed') {
    throw new ChainNotAllowedError()
  }
  if (problem) {
    throw new Error(problem)
  }
  assertSigner(secretKey, address)
  if (isStale(stamp)) {
    throw new StaleReviewError()
  }
  const bytes = messageBytes(request, address)
  await assertUnlocked()
  return {
    kind: 'signature',
    signature: toBase64(signSolanaMessage(bytes, secretKey)),
  }
}

export const solanaAdapter: ChainAdapter = {
  chain: 'solana',
  getBalances: (address) => getSolanaBalances(address),
  buildAction: async (intent, owner) => {
    if (intent.family === 'coffer') {
      return buildCofferSwap(intent, owner)
    }
    throw new Error('Unsupported action')
  },
  review: async (request, owner) => {
    const reviewedAt = Date.now()
    if (request.kind === 'solana.transaction') {
      return reviewTransaction(request, owner, reviewedAt)
    }
    if (request.kind === 'solana.message' || request.kind === 'solana.signIn') {
      return reviewMessage(request, owner, reviewedAt)
    }
    throw new Error('Unsupported request')
  },
  execute: async (request, keys) => {
    const stamp = takeStamp(request)
    if (request.kind === 'solana.transaction') {
      return executeTransaction(request, keys, stamp)
    }
    return executeMessage(request, keys, stamp)
  },
  confirm: async (result) => {
    if (result.kind === 'solana.submitted') {
      return confirmSolanaSignature(getConnection(), result.signature)
    }
    if (result.kind === 'signature') {
      return 'confirmed'
    }
    if (result.kind === 'solana.signed') {
      return 'unknown'
    }
    throw new Error('Unsupported result')
  },
}
