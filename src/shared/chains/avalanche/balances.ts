import { isAddress } from 'viem'

import type {
  BalancesResult,
  EvmAddress,
  TokenBalance,
} from '@/shared/types/chain'

import { getAvalancheClient, isAvalancheMainnet } from './client'
import {
  AVAX_TOKEN,
  ERC20_ABI,
  ERC20_TOKENS,
  EVM_CHAIN_ID_MISMATCH,
} from './constants'

export const getAvalancheBalances = async (
  owner: string
): Promise<BalancesResult & { unavailableTokens?: EvmAddress[] }> => {
  if (!isAddress(owner)) return { status: 'unavailable', reason: 'badAddress' }
  const client = getAvalancheClient()
  try {
    if (!(await isAvalancheMainnet(client)))
      return { status: 'unavailable', reason: EVM_CHAIN_ID_MISMATCH }
    const rows: (TokenBalance | { unavailable: EvmAddress })[] =
      await Promise.all([
        client
          .getBalance({ address: owner })
          .then((raw) => ({ ...AVAX_TOKEN, raw })),
        ...ERC20_TOKENS.map(async (token) => {
          try {
            const raw = await client.readContract({
              address: token.id,
              abi: ERC20_ABI,
              functionName: 'balanceOf',
              args: [owner],
            })
            return { ...token, raw }
          } catch (error) {
            if (token.symbol === 'USDC' || token.symbol === 'WAVAX') throw error
            return { unavailable: token.id }
          }
        }),
      ])
    const balances: TokenBalance[] = []
    const unavailableTokens: EvmAddress[] = []
    for (const row of rows) {
      // Preserve an explicit unknown for unavailable optional reads. A known
      // zero is simply hidden and never added to the unavailable list.
      if ('unavailable' in row) unavailableTokens.push(row.unavailable)
      else if (row.raw > 0n || ['AVAX', 'USDC', 'WAVAX'].includes(row.symbol))
        balances.push(row)
    }
    return {
      status: 'ok',
      balances,
      ...(unavailableTokens.length ? { unavailableTokens } : {}),
    }
  } catch {
    return { status: 'unavailable', reason: 'rpcUnavailable' }
  }
}
