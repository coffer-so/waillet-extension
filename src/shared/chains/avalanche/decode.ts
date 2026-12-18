import { decodeFunctionData, getAddress, isAddress, isAddressEqual } from 'viem'
import type { Hex } from 'viem'

import { AvalancheAddresses } from '@/shared/constants/tokens'
import type { EvmAddress } from '@/shared/types/chain'

import { AAVE_POOL_ABI, ERC20_ABI, NFT_ABI } from './constants'
import type { DecodedCall, PoolCall, TokenCall } from './types'

const TOKEN_CALL_ABI = [...ERC20_ABI, ...NFT_ABI] as const

const decodePoolCall = (data: Hex): PoolCall => {
  const call = decodeFunctionData({ abi: AAVE_POOL_ABI, data })
  if (call.functionName === 'supply') {
    const [asset, amount, onBehalfOf, referralCode] = call.args
    return { kind: 'aave.supply', asset, amount, onBehalfOf, referralCode }
  }
  const [asset, amount, to] = call.args
  return { kind: 'aave.withdraw', asset, amount, to }
}

const decodeTokenCall = (contract: EvmAddress, data: Hex): TokenCall | null => {
  const call = decodeFunctionData({ abi: TOKEN_CALL_ABI, data })
  if (
    call.functionName === 'approve' ||
    call.functionName === 'increaseAllowance'
  ) {
    const [spender, amount] = call.args
    return { kind: 'erc20.approve', contract, spender, amount }
  }
  if (call.functionName === 'transfer') {
    const [to, amount] = call.args
    return { kind: 'erc20.transfer', contract, to, amount }
  }
  if (call.functionName === 'transferFrom') {
    const [from, to, amount] = call.args
    return { kind: 'erc20.transferFrom', contract, from, to, amount }
  }
  if (call.functionName === 'setApprovalForAll') {
    const [operator, approved] = call.args
    return { kind: 'nft.setApprovalForAll', contract, operator, approved }
  }
  return null
}

export const decodeCall = (to: EvmAddress, data: Hex): DecodedCall | null => {
  if (!isAddress(to, { strict: false })) return null
  try {
    if (isAddressEqual(to, AvalancheAddresses.aavePool))
      return decodePoolCall(data)
    return decodeTokenCall(getAddress(to), data)
  } catch {
    return null
  }
}
