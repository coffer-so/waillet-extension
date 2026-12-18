import { isAddressEqual } from 'viem'

import { StaleReviewError } from '@/shared/lib/errors'
import { assertUnlocked } from '@/shared/lib/session/assertUnlocked'
import type { DerivedKeys, EvmAddress } from '@/shared/types/chain'
import { REVIEW_TTL_MS } from '@/shared/types/review'
import type {
  ChainAdapter,
  Confirmation,
  ExecuteResult,
  SignRequest,
} from '@/shared/types/review'

import { buildAaveAction } from './aave'
import { getAvalancheBalances } from './balances'
import { assertAvalancheMainnet, getAvalancheClient } from './client'
import { confirmEvmTransaction } from './confirm'
import { checkAvalanchePlan } from './plans'
import { reviewEvmRequest } from './review'
import {
  signEvmPersonalMessage,
  signEvmTransaction,
  signEvmTypedData,
  toAvalancheAccount,
} from './sign'
import { reviewStamps } from './stamps'
import { submitEvmTransaction } from './submit'
import { buildEvmTransfer } from './transfer'
import type { TransactionStamp } from './types'
import { buildUniswapLP, checkedLocalMint } from './uniswapLiquidity'

const takeStamp = (request: SignRequest) => {
  const stamp = reviewStamps.get(request)
  reviewStamps.delete(request)
  if (!stamp || Date.now() - stamp.reviewedAt > REVIEW_TTL_MS)
    throw new StaleReviewError()
  return stamp
}

const assertFresh = async (owner: EvmAddress, stamp: TransactionStamp) => {
  const client = getAvalancheClient()
  await assertAvalancheMainnet(client)
  const [nonce, fees] = await Promise.all([
    client.getTransactionCount({ address: owner, blockTag: 'pending' }),
    client.estimateFeesPerGas(),
  ])
  if (nonce !== stamp.nonce || fees.maxFeePerGas > stamp.maxFeePerGas)
    throw new StaleReviewError()
}

const execute = async (
  request: SignRequest,
  keys: DerivedKeys
): Promise<ExecuteResult> => {
  const stamp = takeStamp(request)
  const account = toAvalancheAccount(keys)
  if (!isAddressEqual(account.address, stamp.owner))
    throw new StaleReviewError()
  if (request.kind === 'evm.transaction' && stamp.kind === 'transaction') {
    await assertFresh(account.address, stamp)
    if (
      typeof checkedLocalMint(request, account.address) === 'string' ||
      (await checkAvalanchePlan(request, getAvalancheClient(), account.address))
    )
      throw new StaleReviewError()
    await assertUnlocked()
    const serialized = await signEvmTransaction(
      account,
      request.transaction,
      stamp
    )
    return {
      kind: 'evm.submitted',
      hash: await submitEvmTransaction(serialized),
    }
  }
  if (request.kind === 'evm.typedData') {
    await assertUnlocked()
    return {
      kind: 'signature',
      signature: await signEvmTypedData(account, request.typedData),
    }
  }
  if (request.kind === 'evm.personalSign') {
    await assertUnlocked()
    return {
      kind: 'signature',
      signature: await signEvmPersonalMessage(account, request.message),
    }
  }
  throw new Error('Unsupported request')
}

const confirm = async (result: ExecuteResult): Promise<Confirmation> => {
  if (result.kind === 'evm.submitted') return confirmEvmTransaction(result.hash)
  if (result.kind === 'signature') return 'confirmed'
  throw new Error('Unsupported result')
}

export const avalancheAdapter: ChainAdapter = {
  chain: 'avalanche',
  getBalances: getAvalancheBalances,
  buildAction: async (intent, owner) => {
    if (intent.family !== 'avalanche') throw new Error('Unsupported action')
    if (intent.op === 'transfer') return buildEvmTransfer(intent, owner)
    if (intent.op === 'lp')
      return buildUniswapLP({ wavax: intent.wavax, usdc: intent.usdc }, owner)
    return buildAaveAction(intent, owner)
  },
  review: reviewEvmRequest,
  execute,
  confirm,
}
