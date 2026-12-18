const ENGLISH_SEND_VERBS: ReadonlySet<string> = new Set(['send', 'transfer'])
const RUSSIAN_SEND_VERBS: ReadonlySet<string> = new Set([
  'отправь',
  'переведи',
  'отправить',
  'перевести',
  'скинь',
])
const RUSSIAN_JOINS: ReadonlySet<string> = new Set(['на', 'для', 'по'])
const RUSSIAN_NOUNS: ReadonlySet<string> = new Set([
  'кошелек',
  'кошелёк',
  'адрес',
])
const RUSSIAN_SWAP_VERBS: ReadonlySet<string> = new Set([
  'обменяй',
  'свапни',
  'поменяй',
])
const SWAP_JOINS: ReadonlySet<string> = new Set(['to', 'for', 'into', '->'])
const AAVE_OPERATIONS = ['supply', 'withdraw', 'borrow', 'repay'] as const
const SWAP_TOKENS = ['avax', 'wavax'] as const

const AMOUNT = /^\d+(\.\d+)?$/
const PERCENT = /^(\d+(?:\.\d{1,2})?)%$/
const MAX_SLIPPAGE_BPS = 500
const DEFAULT_SLIPPAGE_BPS = 50

export type SendIntent = {
  kind: 'send'
  amount: string
  asset: string
  recipient: string
}

export type SwapIntent = {
  kind: 'swap'
  amount: string
  tokenIn: 'AVAX' | 'WAVAX'
  slippageBps: number
}

export type AaveIntent = {
  kind: 'aave'
  operation: (typeof AAVE_OPERATIONS)[number]
  asset: 'USDC' | 'WAVAX'
  amount: string
}

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean)

const isAmount = (value: string) => {
  if (!AMOUNT.test(value)) return false
  const [whole = ''] = value.split('.')
  return whole.length === 1 || !whole.startsWith('0')
}

const sendParts = (rest: string[], russian: boolean) => {
  const [amount, asset, third, fourth, fifth] = rest
  if (rest.length === 3) return [amount, asset, third]
  const join = third?.toLowerCase() ?? ''
  if (rest.length === 4) {
    const joined = russian ? RUSSIAN_JOINS.has(join) : join === 'to'
    return joined ? [amount, asset, fourth] : null
  }
  if (
    rest.length === 5 &&
    russian &&
    join === 'на' &&
    RUSSIAN_NOUNS.has(fourth?.toLowerCase() ?? '')
  )
    return [amount, asset, fifth]
  return null
}

export const parseSendIntent = (text: string): SendIntent | null => {
  const [verb = '', ...rest] = words(text)
  const lower = verb.toLowerCase()
  const russian = RUSSIAN_SEND_VERBS.has(lower)
  if (!russian && !ENGLISH_SEND_VERBS.has(lower)) return null
  const parts = sendParts(rest, russian)
  if (!parts) return null
  const [rawAmount, asset, recipient] = parts
  if (!rawAmount || !asset || !recipient) return null
  const amount = russian ? rawAmount.replace(',', '.') : rawAmount
  if (!isAmount(amount)) return null
  return { kind: 'send', amount, asset, recipient }
}

const normalizedWords = (text: string) => {
  const trimmed = text.trim()
  const stripped = /[?!.]$/.test(trimmed) ? trimmed.slice(0, -1) : trimmed
  return words(stripped.toLowerCase())
}

const stripPrefix = (list: string[], prefix: string[]) =>
  prefix.every((word, index) => list[index] === word)
    ? list.slice(prefix.length)
    : null

const stripSuffix = (list: string[], suffix: string[]) =>
  list.length >= suffix.length &&
  suffix.every(
    (word, index) => list[list.length - suffix.length + index] === word
  )
    ? list.slice(0, list.length - suffix.length)
    : null

const slippageBps = (percent: string) => {
  const [, value] = PERCENT.exec(percent) ?? []
  if (!value) return null
  const [whole = '0', fraction = ''] = value.split('.')
  const bps = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  return bps <= MAX_SLIPPAGE_BPS ? bps : null
}

const swapToken = (value: string | undefined) =>
  SWAP_TOKENS.find((token) => token === value) ?? null

const englishCommand = (list: string[]) => {
  const unprefixed =
    stripPrefix(list, ['please']) ?? stripPrefix(list, ['can', 'you']) ?? list
  const trailing = stripSuffix(unprefixed, ['on', 'avalanche'])
  const base = trailing ?? unprefixed
  const command =
    base[0] === 'uniswap' && base[1] === 'swap' ? base.slice(1) : base
  return { command, trailing: trailing !== null }
}

const englishSwap = (list: string[]): SwapIntent | null => {
  const { command, trailing } = englishCommand(list)
  const [verb, amount = '', token, join, ...tail] = command
  const tokenIn = swapToken(token)
  if (verb !== 'swap' || !tokenIn || !SWAP_JOINS.has(join ?? '')) return null
  if (!isAmount(amount)) return null
  const output = stripPrefix(tail, ['native']) ?? tail
  const afterOutput = stripPrefix(output, ['usdc'])
  if (!afterOutput) return null
  const chainSuffix = stripPrefix(afterOutput, ['on', 'avalanche'])
  if (chainSuffix && trailing) return null
  const rest = chainSuffix ?? afterOutput
  if (rest.length === 0)
    return swapIntent(amount, tokenIn, DEFAULT_SLIPPAGE_BPS)
  const [withWord, percent = '', slippageWord] = rest
  if (rest.length !== 3 || withWord !== 'with' || slippageWord !== 'slippage')
    return null
  const bps = slippageBps(percent)
  return bps === null ? null : swapIntent(amount, tokenIn, bps)
}

const russianSwap = (list: string[]): SwapIntent | null => {
  const base =
    stripSuffix(list, ['в', 'сети', 'avalanche']) ??
    stripSuffix(list, ['на', 'avalanche']) ??
    list
  const [verb = '', rawAmount = '', token, join, ...tail] = base
  const tokenIn = swapToken(token)
  if (!RUSSIAN_SWAP_VERBS.has(verb) || !tokenIn || join !== 'на') return null
  const amount = rawAmount.replace(',', '.')
  if (!isAmount(amount)) return null
  const rest = stripPrefix(tail, ['нативный']) ?? tail
  if (rest.length === 1 && rest[0] === 'usdc')
    return swapIntent(amount, tokenIn, DEFAULT_SLIPPAGE_BPS)
  const [output, withWord, slippageWord, percent = ''] = rest
  if (
    rest.length !== 4 ||
    output !== 'usdc' ||
    withWord !== 'с' ||
    slippageWord !== 'проскальзыванием'
  )
    return null
  const bps = slippageBps(percent.replace(',', '.'))
  return bps === null ? null : swapIntent(amount, tokenIn, bps)
}

const swapIntent = (
  amount: string,
  token: (typeof SWAP_TOKENS)[number],
  bps: number
): SwapIntent => ({
  kind: 'swap',
  amount,
  tokenIn: token === 'avax' ? 'AVAX' : 'WAVAX',
  slippageBps: bps,
})

export const parseSwapIntent = (text: string): SwapIntent | null => {
  const list = normalizedWords(text)
  return RUSSIAN_SWAP_VERBS.has(list[0] ?? '')
    ? russianSwap(list)
    : englishSwap(list)
}

export const parseAaveIntent = (text: string): AaveIntent | null => {
  const { command } = englishCommand(normalizedWords(text))
  const [protocol, operation, amount = '', token] = command
  const op = AAVE_OPERATIONS.find((item) => item === operation)
  if (command.length !== 4 || protocol !== 'aave' || !op) return null
  if (!isAmount(amount)) return null
  if (token !== 'usdc' && token !== 'wavax') return null
  return {
    kind: 'aave',
    operation: op,
    asset: token === 'usdc' ? 'USDC' : 'WAVAX',
    amount,
  }
}
