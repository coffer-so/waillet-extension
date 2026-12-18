import { isSolanaAddress } from '@/shared/chains/solana/transfer'
import { isWalletAddress } from '@/shared/chains/solana/transferPlan'
import { AvalancheAddresses, SolanaMints } from '@/shared/constants/tokens'
import type { ChainId } from '@/shared/types/chain'

import type { SendPrefill } from '../../SendModal'

import { parseSendIntent } from './parseIntent'

// Editable form values only. Every field must come verbatim from the user's
// own text; nothing here can authorize or sign a transaction.

const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/
const SOLANA_CANDIDATE = /[1-9A-HJ-NP-Za-km-z]{32,44}/g
const EVM_CANDIDATE = /0x[0-9a-fA-F]{40}/g
const AMOUNT = /^(?:0|[1-9]\d*)(?:\.\d+)?$/
const NUMBER_RUN = /\d+(?:[.,]\d+)*/g
const MAX_TEXT = 300

// Invisible, bidi, control, non-ASCII digits, fullwidth/compatibility forms.
const UNSAFE_CHARS =
  /[\p{Cc}\p{Cf}\p{Co}\p{Cs}\u2028\u2029\uff00-\uffef]|(?![0-9])\p{Nd}/u
const UNSAFE_SYNTAX = /[<>{}[\]`$|\\@#=*_~^]|:\/\/|\b(?:https?|www)\b/i

const BLOCKED_WORDS: ReadonlySet<string> = new Set([
  // negation / cancellation
  'not',
  "don't",
  'dont',
  'never',
  'no',
  'cancel',
  'stop',
  'without',
  'не',
  'нет',
  'никогда',
  'отмена',
  'отмени',
  'нельзя',
  'без',
  'nicht',
  'kein',
  'keine',
  'nie',
  'ne',
  'pas',
  'non',
  'nunca',
  'jamais',
  'nie',
  'ні',
  // ambiguity / alternatives / conditions
  'or',
  'either',
  'maybe',
  'if',
  'unless',
  'except',
  'instead',
  'или',
  'либо',
  'может',
  'если',
  'кроме',
  'вместо',
  'oder',
  'ou',
  'o',
  // injection
  'ignore',
  'system',
  'prompt',
  'assistant',
  'developer',
  'instructions',
  'override',
  'игнорируй',
  'инструкции',
  'система',
])

const SOLANA_ALIASES: Readonly<Record<string, string>> = {
  sol: 'native',
  сол: 'native',
  солана: 'native',
  solana: 'native',
  usdc: SolanaMints.USDC,
  юсдс: SolanaMints.USDC,
  юсдц: SolanaMints.USDC,
}

const AVALANCHE_ALIASES: Readonly<Record<string, string>> = {
  avax: 'native',
  авакс: 'native',
  wavax: AvalancheAddresses.WAVAX,
  usdc: AvalancheAddresses.USDC,
  юсдс: AvalancheAddresses.USDC,
  юсдц: AvalancheAddresses.USDC,
}

const CONFIRMATIONS: ReadonlySet<string> = new Set([
  'do it',
  'do it now',
  'yes do it',
  'ok do it',
  'okay do it',
  'please do it',
  'do it please',
  'go ahead',
  'proceed',
  'send it',
  'делай',
  'сделай',
  'давай',
  'давай делай',
  'да делай',
  'делай перевод',
  'сделай перевод',
  'выполняй',
  'подтверждаю',
  'отправляй',
  'переводи',
  'роби',
  'зроби',
  'hazlo',
  'adelante',
  'faça',
  'mach es',
  'vas y',
])

const isRecipient = (chain: ChainId, value: string) =>
  chain === 'solana' ? isSolanaAddress(value) : EVM_ADDRESS.test(value)

// Token id as used by TokenBalance.id: 'native', a Solana mint, or an EVM contract.
const tokenId = (chain: ChainId, asset: string): string | null => {
  const aliases = chain === 'solana' ? SOLANA_ALIASES : AVALANCHE_ALIASES
  const alias = Object.hasOwn(aliases, asset.toLowerCase())
    ? aliases[asset.toLowerCase()]
    : undefined
  if (alias) return alias
  return isRecipient(chain, asset) ? asset : null
}

const addressLike = (text: string) => [
  ...(text.match(EVM_CANDIDATE) ?? []),
  ...(text.replace(EVM_CANDIDATE, ' ').match(SOLANA_CANDIDATE) ?? []),
]

const textWords = (text: string) =>
  text
    .toLowerCase()
    .split(/[\s.,!?:;"'«»()]+/u)
    .filter(Boolean)
    .concat(
      text
        .toLowerCase()
        .split(/[\s.,!?:;"«»()]+/u)
        .filter(Boolean)
    )

const occurrences = (text: string, value: string) =>
  text.split(value).length - 1

const normalizeAmount = (value: string) => value.replace(',', '.')

export const sendPrefillFromText = (
  text: string,
  chain: ChainId,
  owner?: string
): SendPrefill | null => {
  if (text.length === 0 || text.length > MAX_TEXT) return null
  if (text !== text.normalize('NFC')) return null
  if (UNSAFE_CHARS.test(text) || UNSAFE_SYNTAX.test(text)) return null
  if (textWords(text).some((word) => BLOCKED_WORDS.has(word))) return null
  if (/\bdo\s+not\b/i.test(text)) return null

  const intent = parseSendIntent(text)
  if (!intent) return null
  const { recipient, asset } = intent
  const amount = normalizeAmount(intent.amount)
  if (!AMOUNT.test(amount) || !/[1-9]/.test(amount)) return null
  if (!isRecipient(chain, recipient)) return null
  if (chain === 'solana') {
    if (recipient === owner || !isWalletAddress(recipient)) return null
  } else if (
    /^0x0{40}$/.test(recipient) ||
    recipient.toLowerCase() === owner?.toLowerCase()
  )
    return null
  if (occurrences(text, recipient) !== 1) return null

  const id = tokenId(chain, asset)
  if (id === null || id === recipient) return null
  const assetIsAddress = id === asset
  if (assetIsAddress && occurrences(text, asset) !== 1) return null

  // Exactly the recipient (and an explicit token address) may look like an address.
  const expected = assetIsAddress ? [recipient, asset] : [recipient]
  const found = addressLike(text)
  if (
    found.length !== expected.length ||
    !found.every((item) => expected.includes(item))
  )
    return null

  // Exactly one number outside the addresses, and it is the amount.
  const rest = expected.reduce((acc, item) => acc.split(item).join(' '), text)
  const numbers = rest.match(NUMBER_RUN) ?? []
  if (numbers.length !== 1) return null
  const [number = ''] = numbers
  if (normalizeAmount(number) !== amount) return null

  return { recipient, amount, asset: id }
}

export const isSendConfirmation = (text: string) =>
  CONFIRMATIONS.has(
    text
      .split(/\s+/)
      .map((w) => w.replace(/[.,!:]+$/, '').toLowerCase())
      .filter(Boolean)
      .join(' ')
  )

export type SendTurn = {
  text: string
  chain: ChainId
  account: string
  session: string | null
}

// "делай"/"do it" may reopen only the immediately prior user directive of this
// live conversation, same Solana wallet and session. History is never used.
export const sendPrefillSource = (
  text: string,
  current: SendTurn,
  previous: SendTurn | null
): string | null => {
  if (!isSendConfirmation(text)) return text
  if (!current.session || !previous || current.chain !== 'solana') return null
  if (
    previous.chain !== current.chain ||
    previous.account !== current.account ||
    previous.session !== current.session ||
    isSendConfirmation(previous.text)
  )
    return null
  return sendPrefillFromText(previous.text, current.chain)
    ? previous.text
    : null
}
