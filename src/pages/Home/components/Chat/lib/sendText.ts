import { keccak_256 } from '@noble/hashes/sha3.js'
import bs58 from 'bs58'

// Whitelist grammar for natural-language send directives. Every word must be
// a known verb, filler, asset alias, the amount or an address copied from the
// user's text; anything else (negation, conditions, extra numbers, injected
// instructions, unknown tokens) rejects the whole message.

export type SendParts = { amount: string; asset: string; recipient: string }

const MAX_TEXT = 500
const MAX_AMOUNT = 40

// Plain ASCII, Latin-1/Extended-A/B letters (no × ÷), Cyrillic, a few marks.
const ALLOWED_TEXT = /^[A-Za-z0-9À-ÖØ-öø-ɏЀ-ӿ \t\r\n.,!?:;'’"«»]+$/u
const LATIN = /[A-Za-zÀ-ɏ]/u
const CYRILLIC = /[Ѐ-ӿ]/u
const LEADING = /^["'’«]+/u
const TRAILING = /["'’».,!?:;]+$/u
const APOSTROPHE = /['’]/u
const NUMBER = /^\d+(?:[.,]\d+)?$/
const JOINED = /^(\d+(?:[.,]\d+)?)([a-zа-яё]+)$/iu
const SOLANA_SHAPE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const EVM_SHAPE = /^0x[0-9a-fA-F]{40}$/

const VERBS: ReadonlySet<string> = new Set([
  // en
  'send',
  'transfer',
  'pay',
  // ru
  'отправь',
  'отправьте',
  'отправить',
  'отошли',
  'переведи',
  'переведите',
  'перевести',
  'скинь',
  'скиньте',
  'скинуть',
  'кинь',
  'закинь',
  'перекинь',
  'пошли',
  'пришли',
  'вышли',
  // uk
  'надішли',
  'надішліть',
  'надіслати',
  'відправ',
  'відправте',
  'відправити',
  'переказати',
  'перекажи',
  // es / pt / it
  'envía',
  'envia',
  'enviar',
  'envie',
  'envíe',
  'manda',
  'mandar',
  'mande',
  'transfiere',
  'transfira',
  'transferir',
  'invia',
  'inviare',
  'trasferisci',
  'trasferire',
  // fr
  'envoie',
  'envoyer',
  'envoyez',
  'transfère',
  'transfere',
  'transférer',
  'transferer',
  // de
  'sende',
  'senden',
  'schick',
  'schicke',
  'schicken',
  'überweise',
  'ueberweise',
  'überweisen',
  // pl
  'wyślij',
  'wyslij',
  'wysłać',
  'przelej',
  'prześlij',
  'przeslij',
  // tr
  'gönder',
  'gonder',
  'stuur',
  'verstuur',
  'kirim',
])

// Words that carry no amount, asset or recipient. Must never contain
// negation, alternatives, conditions or pronouns that redirect funds.
const FILLERS: ReadonlySet<string> = new Set([
  // en
  'to',
  'here',
  'recipient',
  'address',
  'wallet',
  'account',
  'this',
  'the',
  'please',
  'pls',
  'plz',
  'kindly',
  'can',
  'could',
  'you',
  'now',
  'of',
  'thanks',
  'thx',
  // ru
  'на',
  'для',
  'по',
  'к',
  'сюда',
  'хочу',
  'вот',
  'этот',
  'этому',
  'адрес',
  'адресу',
  'кошелек',
  'кошелёк',
  'кошельку',
  'получатель',
  'получателю',
  'пожалуйста',
  'плиз',
  'спасибо',
  // uk
  'сюди',
  'цей',
  'адреса',
  'гаманець',
  'отримувачу',
  'будь',
  'ласка',
  'дякую',
  // es / pt / it
  'a',
  'al',
  'ao',
  'para',
  'pra',
  'esta',
  'este',
  'dirección',
  'direccion',
  'endereço',
  'endereco',
  'aquí',
  'aqui',
  'qui',
  'por',
  'per',
  'favor',
  'favore',
  'cartera',
  'billetera',
  'carteira',
  'destinatario',
  'destinatário',
  'indirizzo',
  'portafoglio',
  'gracias',
  'obrigado',
  'grazie',
  // fr
  'à',
  'au',
  'l',
  'cette',
  'adresse',
  'ici',
  'destinataire',
  'portefeuille',
  's',
  'il',
  'vous',
  'plaît',
  'plait',
  'svp',
  'merci',
  // de
  'an',
  'zu',
  'die',
  'diese',
  'hier',
  'hierher',
  'vers',
  'naar',
  'ke',
  'sini',
  'alamat',
  'bitte',
  'empfänger',
  'danke',
  // pl
  'do',
  'adres',
  'tutaj',
  'proszę',
  'prosze',
  'portfel',
  'odbiorcy',
  // tr
  'adrese',
  'adresine',
  'buraya',
  'lütfen',
  'lutfen',
])

const ASSETS: Readonly<Record<string, string>> = {
  sol: 'SOL',
  sols: 'SOL',
  solana: 'SOL',
  сол: 'SOL',
  сола: 'SOL',
  солы: 'SOL',
  солов: 'SOL',
  солана: 'SOL',
  соланы: 'SOL',
  солану: 'SOL',
  usdc: 'USDC',
  юсдс: 'USDC',
  юсдц: 'USDC',
  юсдси: 'USDC',
  avax: 'AVAX',
  авакс: 'AVAX',
  авакса: 'AVAX',
  аваксы: 'AVAX',
  аваксов: 'AVAX',
  wavax: 'WAVAX',
}

const assetAlias = (word: string) =>
  Object.hasOwn(ASSETS, word) ? ASSETS[word] : undefined

type Token =
  | { type: 'verb' | 'filler' }
  | { type: 'amount'; value: string }
  | { type: 'asset'; value: string }
  | { type: 'address'; value: string }

const isSolanaKey = (value: string) => {
  if (!SOLANA_SHAPE.test(value)) return false
  try {
    const bytes = bs58.decode(value)
    return bytes.length === 32 && bs58.encode(bytes) === value
  } catch {
    return false
  }
}

// EIP-55: all-lowercase/all-uppercase hex passes; mixed case must checksum.
const isEvmAddress = (value: string) => {
  if (!EVM_SHAPE.test(value)) return false
  const hex = value.slice(2)
  if (hex === hex.toLowerCase() || hex === hex.toUpperCase()) return true
  const hash = keccak_256(new TextEncoder().encode(hex.toLowerCase()))
  return [...hex].every((char, index) => {
    const byte = hash[index >> 1] ?? 0
    const nibble = index % 2 === 0 ? byte >> 4 : byte & 15
    return nibble >= 8
      ? char === char.toUpperCase()
      : char === char.toLowerCase()
  })
}

// Decimal with '.' or ','; "1,000" / "1.000" are thousands-ambiguous.
export const normalizeAmount = (raw: string): string | null => {
  if (raw.length > MAX_AMOUNT || !NUMBER.test(raw)) return null
  const [whole = '', fraction] = raw.split(/[.,]/)
  if (whole.length > 1 && whole.startsWith('0')) return null
  if (fraction !== undefined && fraction.length === 3 && whole !== '0')
    return null
  if (!/[1-9]/.test(raw)) return null
  return fraction === undefined ? whole : `${whole}.${fraction}`
}

const mixedScript = (word: string) => LATIN.test(word) && CYRILLIC.test(word)

const classifyWord = (word: string): Token[] | null => {
  if (isSolanaKey(word) || isEvmAddress(word))
    return [{ type: 'address', value: word }]
  if (/\d/.test(word)) {
    const amount = normalizeAmount(word)
    if (amount) return [{ type: 'amount', value: amount }]
    const [, number = '', alias = ''] = JOINED.exec(word) ?? []
    const joinedAmount = normalizeAmount(number)
    const asset = assetAlias(alias.toLowerCase())
    return joinedAmount && asset
      ? [
          { type: 'amount', value: joinedAmount },
          { type: 'asset', value: asset },
        ]
      : null
  }
  if (mixedScript(word)) return null
  const parts = word.toLowerCase().split(APOSTROPHE)
  if (parts.length > 1)
    return parts.every((part) => FILLERS.has(part))
      ? parts.map(() => ({ type: 'filler' }))
      : null
  const [lower = ''] = parts
  const asset = assetAlias(lower)
  if (asset) return [{ type: 'asset', value: asset }]
  if (VERBS.has(lower)) return [{ type: 'verb' }]
  if (FILLERS.has(lower)) return [{ type: 'filler' }]
  return null
}

const tokenize = (text: string): Token[] | null => {
  const tokens: Token[] = []
  let previousSeparator = false
  for (const raw of text.split(/[ \t\r\n]+/)) {
    if (!raw) continue
    const word = raw.replace(LEADING, '').replace(TRAILING, '')
    if (!word || (previousSeparator && /^\d/.test(word))) return null
    previousSeparator = /[.,]$/.test(raw)
    if (previousSeparator && NUMBER.test(word)) return null
    const classified = classifyWord(word)
    if (!classified) return null
    tokens.push(...classified)
  }
  return tokens
}

const indexesOf = (tokens: Token[], type: Token['type']) =>
  tokens.flatMap((token, index) => (token.type === type ? [index] : []))

const valueAt = (tokens: Token[], index: number | undefined) => {
  const token = index === undefined ? undefined : tokens[index]
  return token && 'value' in token ? token.value : null
}

export const parseSendText = (text: string): SendParts | null => {
  if (text.length === 0 || text.length > MAX_TEXT) return null
  if (text !== text.normalize('NFC') || !ALLOWED_TEXT.test(text)) return null
  const tokens = tokenize(text)
  if (!tokens) return null

  const verbs = indexesOf(tokens, 'verb')
  const amounts = indexesOf(tokens, 'amount')
  const aliases = indexesOf(tokens, 'asset')
  const addresses = indexesOf(tokens, 'address')
  if (verbs.length !== 1 || amounts.length !== 1 || aliases.length > 1)
    return null
  const [amountAt = -1] = amounts
  const amount = valueAt(tokens, amountAt)
  if (!amount) return null

  if (aliases.length === 1) {
    const [aliasAt = -1] = aliases
    if (Math.abs(aliasAt - amountAt) !== 1 || addresses.length !== 1)
      return null
    const asset = valueAt(tokens, aliasAt)
    const recipient = valueAt(tokens, addresses[0])
    return asset && recipient ? { amount, asset, recipient } : null
  }

  // Explicit mint/contract: the address right after the amount is the asset.
  if (addresses.length !== 2 || !addresses.includes(amountAt + 1)) return null
  const asset = valueAt(tokens, amountAt + 1)
  const recipient = valueAt(
    tokens,
    addresses.find((index) => index !== amountAt + 1)
  )
  if (!asset || !recipient || asset.toLowerCase() === recipient.toLowerCase())
    return null
  return { amount, asset, recipient }
}
