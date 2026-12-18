import { decodeFunctionData, isAddress, isAddressEqual } from 'viem'
import type { Hex } from 'viem'

import { AvalancheAddresses } from '@/shared/constants/tokens'
import type { EvmAddress } from '@/shared/types/chain'

import { AAVE_POOL_ABI, ERC20_ABI, ERC20_TOKENS } from './constants'
import type { DecodedCall, Erc20Token } from './types'

const decodePoolCall = (data: Hex): DecodedCall | null => {
  const call = decodeFunctionData({ abi: AAVE_POOL_ABI, data })
  if (call.functionName === 'supply') {
    const [asset, amount, onBehalfOf, referralCode] = call.args
    return { kind: 'aave.supply', asset, amount, onBehalfOf, referralCode }
  }
  const [asset, amount, to] = call.args
  return { kind: 'aave.withdraw', asset, amount, to }
}

const decodeTokenCall = (token: Erc20Token, data: Hex): DecodedCall | null => {
  const call = decodeFunctionData({ abi: ERC20_ABI, data })
  if (call.functionName === 'approve') {
    const [spender, amount] = call.args
    return { kind: 'erc20.approve', token, spender, amount }
  }
  if (call.functionName === 'transfer') {
    const [to, amount] = call.args
    return { kind: 'erc20.transfer', token, to, amount }
  }
  return null
}

export const decodeCall = (to: EvmAddress, data: Hex): DecodedCall | null => {
  if (!isAddress(to, { strict: false })) return null
  try {
    if (isAddressEqual(to, AvalancheAddresses.aavePool))
      return decodePoolCall(data)
    const token = ERC20_TOKENS.find(({ id }) => isAddressEqual(id, to))
    return token ? decodeTokenCall(token, data) : null
  } catch {
    return null
  }
}
