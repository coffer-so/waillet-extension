import { AVALANCHE_SWAP_OUTPUTS } from '@/shared/constants/tokens'
import type { AvalancheSwapOutput } from '@/shared/constants/tokens'

import { normalizeAmount } from './sendText'

export type SwapIntent = {
  kind: 'swap'
  tokenIn: 'AVAX' | 'WAVAX'
  tokenOut: AvalancheSwapOutput
  slippageBps: number
} & (
  { amount: string; shareBps?: never } | { amount?: never; shareBps: number }
)

const PLEASE = /^(?:please|пожалуйста),? /
const REQUEST =
  /^(?:(?:can|could|would) you|let['’]?s|i want to|давай|(?:я )?хочу|можешь|por favor|s['’]il te plaît|bitte) /
const VERB =
  /^(?:uniswap )?(?:swap|exchange|convert|trade|обменяй|обменять|свапни|свапнуть|свапн[её]м|поменяй|поменять|cambia|intercambia|[ée]change|troque|trocar|tausche) /
const VENUE =
  / (?:on avalanche|на avalanche|в сети avalanche|via uniswap|on uniswap|через uniswap)$/
const SLIPPAGE =
  / (?:with (\d+(?:[.,]\d{1,2})?)% slippage|с проскальзыванием (\d+(?:[.,]\d{1,2})?)%)$/
const PAIR =
  /^(\d+(?:[.,]\d+)?%?|all|max|half|все|всё|половину|todo|tudo|tout|alles|mitad|metade|moitié|hälfte)(?: of)?(?: my| мои| моих)? (w?avax) (?:to|for|into|->|на|в|por|contre|gegen) (?:(native|нативный) )?([a-z.]+)$/

const bps = (value: string) => {
  const [whole = '', decimals = ''] = value.split(/[.,]/)
  if (
    whole.length > 3 ||
    (whole.length > 1 && whole.startsWith('0')) ||
    decimals.length > 2
  )
    return -1
  return Number(whole) * 100 + Number(decimals.padEnd(2, '0'))
}

const quantity = (raw: string) => {
  if (
    ['all', 'max', 'все', 'всё', 'todo', 'tudo', 'tout', 'alles'].includes(raw)
  )
    return { shareBps: 10_000 }
  if (['half', 'половину', 'mitad', 'metade', 'moitié', 'hälfte'].includes(raw))
    return { shareBps: 5_000 }
  if (raw.endsWith('%')) {
    const shareBps = bps(raw.slice(0, -1))
    return shareBps > 0 && shareBps <= 10_000 ? { shareBps } : null
  }
  const amount = normalizeAmount(raw)
  if (!amount || (amount.split('.')[1]?.length ?? 0) > 18) return null
  return { amount }
}

// Match the entire user's directive. Reject negations, extra amounts, unknown
// outputs and conflicting networks instead of signing a substring of the text.
export const parseSwapIntent = (text: string): SwapIntent | null => {
  if (text.length > 1024) return null
  const command = text
    .trim()
    .toLowerCase()
    .replace(/\s+/gu, ' ')
    .replace(/[?!.]$/, '')
    .trim()
    .replace(PLEASE, '')
    .replace(REQUEST, '')
    .replace(PLEASE, '')
  if (!VERB.test(command)) return null
  const body = command.replace(VERB, '')
  const noVenue = body.replace(VENUE, '')
  const tolerance = SLIPPAGE.exec(noVenue)
  const percent = tolerance?.[1] ?? tolerance?.[2]
  const slippageBps = percent === undefined ? 50 : bps(percent)
  if (slippageBps < 0 || slippageBps > 500) return null
  const pair = noVenue.replace(SLIPPAGE, '')
  const [, raw, input, native, output] =
    PAIR.exec(noVenue === body ? pair.replace(VENUE, '') : pair) ?? []
  if (!raw) return null
  const size = quantity(raw)
  const tokenOut = AVALANCHE_SWAP_OUTPUTS.find(
    (symbol) => symbol.toLowerCase() === output
  )
  if (
    !size ||
    !tokenOut ||
    (native && tokenOut !== 'USDC' && tokenOut !== 'USDT')
  )
    return null
  return {
    kind: 'swap',
    tokenIn: input === 'avax' ? 'AVAX' : 'WAVAX',
    tokenOut,
    slippageBps,
    ...size,
  }
}
