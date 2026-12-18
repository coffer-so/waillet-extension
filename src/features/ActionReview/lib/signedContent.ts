import { buildSignInMessage } from '@/shared/chains/solana/signInMessage'
import type { SignRequest } from '@/shared/types/review'

import { SignedContentDictionary } from '../constants'

export type SignedContentRow = { label: string; value: string }

export type SignedContent =
  | { type: 'text'; text: string }
  | { type: 'hex'; hex: string }
  | { type: 'fields'; rows: SignedContentRow[] }

const ALLOWED_CONTROLS = new Set([0x09, 0x0a, 0x0d])
const HIDDEN_RANGES: readonly (readonly [number, number])[] = [
  [0x00, 0x1f],
  [0x7f, 0x9f],
  [0x200b, 0x200f],
  [0x202a, 0x202e],
  [0x2060, 0x2069],
  [0xfeff, 0xfeff],
  [0xfffd, 0xfffd],
]

const isHidden = (char: string) => {
  const code = char.codePointAt(0) ?? 0
  if (ALLOWED_CONTROLS.has(code)) return false
  return HIDDEN_RANGES.some(([from, to]) => code >= from && code <= to)
}

const HEX_BYTES = /^(?:[0-9a-f]{2})*$/i

const toHex = (bytes: Uint8Array) =>
  `0x${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`

const readableText = (bytes: Uint8Array) => {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    return Array.from(text).some(isHidden) ? null : text
  } catch {
    return null
  }
}

const fromBytes = (bytes: Uint8Array): SignedContent => {
  const text = readableText(bytes)
  return text === null
    ? { type: 'hex', hex: toHex(bytes) }
    : { type: 'text', text }
}

const fromBase64 = (value: string) => {
  try {
    return Uint8Array.from(atob(value), (char) => char.charCodeAt(0))
  } catch {
    return null
  }
}

const fromHex = (value: string) => {
  const digits = value.replace(/^0x/i, '')
  if (!HEX_BYTES.test(digits)) return null
  return Uint8Array.from(digits.match(/../g) ?? [], (pair) =>
    Number.parseInt(pair, 16)
  )
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const fieldValue = (value: unknown) =>
  typeof value === 'object' && value !== null
    ? JSON.stringify(value)
    : String(value)

const domainRows = (domain: Record<string, unknown>): SignedContentRow[] =>
  (
    [
      ['domain', domain.name],
      ['chainId', domain.chainId],
      ['verifyingContract', domain.verifyingContract],
    ] as const
  ).flatMap(([key, value]) =>
    value === undefined || value === null
      ? []
      : [{ label: SignedContentDictionary[key], value: fieldValue(value) }]
  )

const typedDataContent = (typedData: string): SignedContent => {
  let parsed: unknown
  try {
    parsed = JSON.parse(typedData)
  } catch {
    return { type: 'text', text: typedData }
  }
  if (!isRecord(parsed)) return { type: 'text', text: typedData }
  const { domain, primaryType, message } = parsed
  const rows = isRecord(domain) ? domainRows(domain) : []
  if (typeof primaryType === 'string') {
    rows.push({
      label: SignedContentDictionary.primaryType,
      value: primaryType,
    })
  }
  if (isRecord(message)) {
    rows.push(
      ...Object.entries(message).map(([label, value]) => ({
        label,
        value: fieldValue(value),
      }))
    )
  }
  return { type: 'fields', rows }
}

const signInContent = (
  request: Extract<SignRequest, { kind: 'solana.signIn' }>,
  owner: string | null
): SignedContent | null => {
  if (owner === null) return null
  try {
    return { type: 'text', text: buildSignInMessage(request.input, owner) }
  } catch {
    return null
  }
}

const bytesContent = (bytes: Uint8Array | null, raw: string): SignedContent =>
  bytes === null ? { type: 'hex', hex: raw } : fromBytes(bytes)

export const signedContent = (
  request: SignRequest,
  owner: string | null
): SignedContent | null => {
  if (request.kind === 'solana.message')
    return bytesContent(fromBase64(request.message), request.message)
  if (request.kind === 'evm.personalSign')
    return bytesContent(fromHex(request.message), request.message)
  if (request.kind === 'solana.signIn') return signInContent(request, owner)
  if (request.kind === 'evm.typedData')
    return typedDataContent(request.typedData)
  return null
}
