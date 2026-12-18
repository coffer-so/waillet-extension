import { encodeFunctionData, getAddress } from 'viem'

import { AvalancheAddresses, TokenDictionary } from '@/shared/constants/tokens'
import type { EvmAddress } from '@/shared/types/chain'
import type { ActionIntent, SignRequest } from '@/shared/types/review'

import { assertAvalancheMainnet, getAvalancheClient } from './client'
import {
  AAVE_POOL_ABI,
  AAVE_REFERRAL_CODE,
  AaveATokens,
  ERC20_ABI,
} from './constants'
import {
  evmTransactionRequest,
  InsufficientBalanceError,
  parseIntentAmount,
} from './transfer'
import { bindWithdrawal } from './withdrawal'

type AaveIntent = Extract<ActionIntent, { op: 'aaveSupply' | 'aaveWithdraw' }>

const USDC = TokenDictionary.avalanche.USDC

const readTokenBalance = (token: EvmAddress, owner: EvmAddress) =>
  getAvalancheClient().readContract({
    address: token,
    abi: ERC20_ABI,
    functionName: 'balanceOf',
    args: [owner],
  })

const readPoolAllowance = (owner: EvmAddress) =>
  getAvalancheClient().readContract({
    address: AvalancheAddresses.USDC,
    abi: ERC20_ABI,
    functionName: 'allowance',
    args: [owner, AvalancheAddresses.aavePool],
  })

const buildSupply = async (
  amount: bigint,
  owner: EvmAddress
): Promise<SignRequest[]> => {
  const [balance, allowance] = await Promise.all([
    readTokenBalance(AvalancheAddresses.USDC, owner),
    readPoolAllowance(owner),
  ])
  if (balance < amount) throw new InsufficientBalanceError(USDC.symbol)
  const supply = evmTransactionRequest({
    to: AvalancheAddresses.aavePool,
    data: encodeFunctionData({
      abi: AAVE_POOL_ABI,
      functionName: 'supply',
      args: [AvalancheAddresses.USDC, amount, owner, AAVE_REFERRAL_CODE],
    }),
  })
  if (allowance >= amount) return [supply]
  const approve = evmTransactionRequest({
    to: AvalancheAddresses.USDC,
    data: encodeFunctionData({
      abi: ERC20_ABI,
      functionName: 'approve',
      args: [AvalancheAddresses.aavePool, amount],
    }),
  })
  return [approve, supply]
}

const buildWithdraw = async (
  amount: bigint,
  owner: EvmAddress
): Promise<SignRequest[]> => {
  const supplied = await readTokenBalance(AaveATokens.USDC, owner)
  if (supplied < amount || amount >= 1n << 128n)
    throw new InsufficientBalanceError(`a${USDC.symbol}`)
  return [
    bindWithdrawal(
      evmTransactionRequest({
        to: AvalancheAddresses.aavePool,
        data: encodeFunctionData({
          abi: AAVE_POOL_ABI,
          functionName: 'withdraw',
          args: [AvalancheAddresses.USDC, amount, owner],
        }),
      }),
      { owner, asset: 'USDC', amount, all: false }
    ),
  ]
}

export const buildAaveAction = async (
  intent: AaveIntent,
  owner: string
): Promise<SignRequest[]> => {
  const amount = parseIntentAmount(intent.amount, USDC.decimals)
  const account = getAddress(owner)
  await assertAvalancheMainnet(getAvalancheClient())
  return intent.op === 'aaveSupply'
    ? buildSupply(amount, account)
    : buildWithdraw(amount, account)
}
