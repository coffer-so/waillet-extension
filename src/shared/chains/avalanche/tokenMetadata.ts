import { getAddress, isAddress, isAddressEqual } from 'viem'

import type { EvmAddress, TokenRef } from '@/shared/types/chain'
import { shortenAddress } from '@/shared/utils/format'

import { getAvalancheClient } from './client'
import { ERC20_ABI, ERC20_TOKENS, TOKEN_SYMBOL_MAX_LENGTH } from './constants'

export const findPinnedToken = (address: string) =>
  isAddress(address)
    ? (ERC20_TOKENS.find(({ id }) => isAddressEqual(id, address)) ?? null)
    : null

const readSymbol = (address: EvmAddress) =>
  getAvalancheClient()
    .readContract({ address, abi: ERC20_ABI, functionName: 'symbol' })
    .then((symbol) => symbol.trim().slice(0, TOKEN_SYMBOL_MAX_LENGTH) || null)
    .catch(() => null)

const readDecimals = (address: EvmAddress) =>
  getAvalancheClient()
    .readContract({ address, abi: ERC20_ABI, functionName: 'decimals' })
    .catch(() => null)

export const resolveToken = async (contract: EvmAddress): Promise<TokenRef> => {
  const pinned = findPinnedToken(contract)
  if (pinned) return pinned
  const id = getAddress(contract)
  const [symbol, decimals] = await Promise.all([
    readSymbol(id),
    readDecimals(id),
  ])
  return {
    chain: 'avalanche',
    id,
    symbol: symbol ?? shortenAddress(id, 6, 4),
    decimals: decimals ?? 0,
  }
}
