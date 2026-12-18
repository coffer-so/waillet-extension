import { decodeFunctionData, getAddress, isAddress, isAddressEqual } from 'viem'
import type { Hex } from 'viem'

import { AvalancheAddresses } from '@/shared/constants/tokens'
import type { EvmAddress } from '@/shared/types/chain'

import { AAVE_POOL_ABI, ERC20_ABI, NFT_ABI, SWAP_ROUTER_ABI } from './constants'
import type { DecodedCall, PoolCall, SwapCall, TokenCall } from './types'

const TOKEN_CALL_ABI = [...ERC20_ABI, ...NFT_ABI] as const

const decodePoolCall = (data: Hex): PoolCall => {
  const call = decodeFunctionData({ abi: AAVE_POOL_ABI, data })
  if (call.functionName === 'supply') {
    const [asset, amount, onBehalfOf, referralCode] = call.args
    return { kind: 'aave.supply', asset, amount, onBehalfOf, referralCode }
  }
  if (call.functionName === 'borrow') {
    const [asset, amount, interestRateMode, referralCode, onBehalfOf] =
      call.args
    return {
      kind: 'aave.borrow',
      asset,
      amount,
      interestRateMode,
      referralCode,
      onBehalfOf,
    }
  }
  if (call.functionName === 'repay') {
    const [asset, amount, interestRateMode, onBehalfOf] = call.args
    return { kind: 'aave.repay', asset, amount, interestRateMode, onBehalfOf }
  }
  const [asset, amount, to] = call.args
  return { kind: 'aave.withdraw', asset, amount, to }
}

export const decodeSwapCall = (data: Hex): SwapCall | null => {
  const outer = decodeFunctionData({ abi: SWAP_ROUTER_ABI, data })
  if (outer.functionName !== 'multicall') return null
  const [deadline, calls] = outer.args
  const [inner] = calls
  if (calls.length !== 1 || inner === undefined) return null
  const swap = decodeFunctionData({ abi: SWAP_ROUTER_ABI, data: inner })
  if (swap.functionName !== 'exactInputSingle') return null
  const [params] = swap.args
  return { kind: 'uniswap.exactInputSingle', deadline, ...params }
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
    if (isAddressEqual(to, AvalancheAddresses.swapRouter))
      return decodeSwapCall(data)
    return decodeTokenCall(getAddress(to), data)
  } catch {
    return null
  }
}
