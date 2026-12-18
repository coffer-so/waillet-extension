import { isAddress } from 'viem'

import type { BalancesResult, TokenBalance } from '@/shared/types/chain'

import { getAvalancheClient, isAvalancheMainnet } from './client'
import {
  AVAX_TOKEN,
  ERC20_ABI,
  ERC20_TOKENS,
  EVM_CHAIN_ID_MISMATCH,
} from './constants'

export const getAvalancheBalances = async (
  owner: string
): Promise<BalancesResult> => {
  if (!isAddress(owner)) return { status: 'unavailable', reason: 'badAddress' }
  const client = getAvalancheClient()
  try {
    if (!(await isAvalancheMainnet(client)))
      return { status: 'unavailable', reason: EVM_CHAIN_ID_MISMATCH }
    const balances: TokenBalance[] = await Promise.all([
      client
        .getBalance({ address: owner })
        .then((raw) => ({ ...AVAX_TOKEN, raw })),
      ...ERC20_TOKENS.map((token) =>
        client
          .readContract({
            address: token.id,
            abi: ERC20_ABI,
            functionName: 'balanceOf',
            args: [owner],
          })
          .then((raw) => ({ ...token, raw }))
      ),
    ])
    return { status: 'ok', balances }
  } catch {
    return { status: 'unavailable', reason: 'rpcUnavailable' }
  }
}
