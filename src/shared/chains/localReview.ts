import type { ActionIntent, SignRequest } from '@/shared/types/review'

import { getUniswapLPDetails } from './avalanche/uniswapLiquidity'
import { getCofferCreateDetails } from './solana/cofferCreate'
import { getLiquidityDetails } from './solana/cofferLiquidity'
import { getCofferSwapDetails } from './solana/cofferSwap'
import { getJupiterSwapDetails } from './solana/jupiterSwap'
import { getKaminoDetails } from './solana/kamino'

type Row = { label: string; value: string }
const reviews = new WeakMap<SignRequest, Row[]>()

// Only the wallet's local builder can associate a summary with a signable
// object. JSON from a server, dApp or chat history cannot populate this map.
export const attachLocalReview = (
  request: SignRequest,
  intent: ActionIntent,
  summary: string,
  step: number,
  count: number
) => {
  const title = {
    coffer: 'Coffer',
    jupiter: 'Jupiter',
    kamino: 'Kamino',
    avalanche: 'Uniswap V3',
  }[intent.family]
  const rows = [{ label: title + ' ' + intent.op, value: summary }]
  if (count > 1)
    rows.unshift({ label: 'Step', value: String(step) + ' of ' + count })
  if (intent.family === 'jupiter') {
    const quote = getJupiterSwapDetails(request)
    if (!quote) throw new Error('Missing local swap quote.')
    rows.push(
      { label: 'Expected', value: quote.expected },
      { label: 'Minimum', value: quote.minimum }
    )
  } else if (intent.family === 'kamino') {
    rows.push(...(getKaminoDetails(request) ?? []))
  } else if (intent.family === 'coffer' && intent.op === 'swap') {
    rows.push(...(getCofferSwapDetails(request) ?? []))
  } else if (intent.family === 'coffer' && intent.op === 'create') {
    const details = getCofferCreateDetails(request)
    if (!details) throw new Error('Missing local pool configuration.')
    rows.push(...details.filter((row) => row.label !== 'Step'))
  } else if (intent.family === 'coffer' && 'pool' in intent) {
    const details = getLiquidityDetails(request)
    if (!details) throw new Error('Missing local liquidity quote.')
    rows.push(...details)
  } else if (intent.op === 'lp') {
    rows.push(...(getUniswapLPDetails(request) ?? []))
    rows.push(
      { label: 'Range', value: 'Full range · 0.3% fee' },
      { label: 'Risk', value: 'Pool assets can diverge in value.' }
    )
  }
  reviews.set(request, rows)
}

export const localReview = (request: SignRequest) => reviews.get(request)
