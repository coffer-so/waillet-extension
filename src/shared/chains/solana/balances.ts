import { PublicKey } from '@solana/web3.js'
import type { Connection, ParsedAccountData } from '@solana/web3.js'

import { ChainDictionary } from '@/shared/config/chains'
import type { BalancesResult, TokenBalance } from '@/shared/types/chain'

import {
  RpcFailureReason,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
} from './constants'
import { assertMainnet, getConnection, WrongNetworkError } from './rpc'
import { describeMint } from './tokenRef'

type ParsedTokenAccount = { account: { data: ParsedAccountData } }

const RAW_AMOUNT = /^\d+$/

const readTokenAmount = (entry: ParsedTokenAccount) => {
  const info: unknown = entry.account.data.parsed?.info
  if (typeof info !== 'object' || info === null) {
    throw new Error('Malformed token account')
  }
  const { mint, tokenAmount } = info as {
    mint?: unknown
    tokenAmount?: { amount?: unknown; decimals?: unknown }
  }
  const amount = tokenAmount?.amount
  const decimals = tokenAmount?.decimals
  if (
    typeof mint !== 'string' ||
    typeof amount !== 'string' ||
    !RAW_AMOUNT.test(amount) ||
    typeof decimals !== 'number'
  ) {
    throw new Error('Malformed token account')
  }
  return { mint, raw: BigInt(amount), decimals }
}

const aggregate = (entries: ParsedTokenAccount[]): TokenBalance[] => {
  const totals = new Map<string, TokenBalance>()
  for (const entry of entries) {
    const { mint, raw, decimals } = readTokenAmount(entry)
    const known = totals.get(mint)
    if (known && known.decimals !== decimals) {
      throw new Error('Inconsistent mint decimals')
    }
    totals.set(mint, {
      ...describeMint(mint, decimals),
      raw: (known?.raw ?? 0n) + raw,
    })
  }
  return [...totals.values()]
}

export const getSolanaBalances = async (
  owner: string,
  connection: Connection = getConnection()
): Promise<BalancesResult> => {
  try {
    await assertMainnet(connection)
    const key = new PublicKey(owner)
    const [lamports, legacy, token2022] = await Promise.all([
      connection.getBalance(key, 'confirmed'),
      connection.getParsedTokenAccountsByOwner(
        key,
        { programId: TOKEN_PROGRAM_ID },
        'confirmed'
      ),
      connection.getParsedTokenAccountsByOwner(
        key,
        { programId: TOKEN_2022_PROGRAM_ID },
        'confirmed'
      ),
    ])
    return {
      status: 'ok',
      balances: [
        { ...ChainDictionary.solana.nativeToken, raw: BigInt(lamports) },
        ...aggregate([...legacy.value, ...token2022.value]),
      ],
    }
  } catch (error) {
    return {
      status: 'unavailable',
      reason:
        error instanceof WrongNetworkError
          ? RpcFailureReason.wrongNetwork
          : RpcFailureReason.rpcUnavailable,
    }
  }
}
