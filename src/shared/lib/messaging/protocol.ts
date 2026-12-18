import { z } from 'zod'

import type { ChainId } from '@/shared/types/chain'

export const Channel = {
  page: 'waillet:page',
  content: 'waillet:content',
  dapp: 'waillet:dapp',
  approval: 'waillet:approval',
  session: 'waillet:session',
} as const

export type ChannelName = (typeof Channel)[keyof typeof Channel]

export const DAPP_METHODS = [
  'connect',
  'disconnect',
  'signIn',
  'signMessage',
  'signTransaction',
  'signAllTransactions',
  'signAndSendTransaction',
  'eth_requestAccounts',
  'eth_accounts',
  'eth_chainId',
  'eth_sendTransaction',
  'personal_sign',
  'eth_signTypedData_v4',
  'wallet_switchEthereumChain',
] as const

export type DappMethod = (typeof DAPP_METHODS)[number]
export type DappRequest = {
  id: string
  chain: ChainId
  method: DappMethod
  params: unknown
}
export type DappResponse = {
  id: string
  result?: unknown
  error?: { code: number; message: string }
}
export type PendingDappRequest = DappRequest & {
  origin: string
  tabId: number | null
  address: string
  createdAt: number
}
export type SessionMessage =
  | { op: 'get' }
  | { op: 'set'; key: number[] }
  | { op: 'touch' }
  | { op: 'clear' }
export type SessionReply = { key: number[] | null }
export type ApprovalMessage =
  | { op: 'get'; id: string }
  | {
      op: 'answer'
      id: string
      result?: unknown
      error?: DappResponse['error']
    }
export type Grant = {
  chain: ChainId
  origin: string
  address: string
  grantedAt: number
}
export type ChannelEnvelope<T> = { channel: ChannelName; data: T }
export type ApprovalGetReply = { request: PendingDappRequest | null }
export type ApprovalAnswerReply = { ok: boolean }

export const RpcError = {
  userRejected: { code: 4001, message: 'User rejected the request' },
  unauthorized: { code: 4100, message: 'Not connected' },
  unsupported: { code: 4200, message: 'Unsupported method' },
  chainNotAllowed: { code: 4902, message: 'Chain not supported' },
  expired: { code: 4900, message: 'Request expired' },
} as const

const chainSchema = z.enum(['solana', 'avalanche'])
const errorSchema = z.object({ code: z.number().int(), message: z.string() })
const byteSchema = z.number().int().min(0).max(255)

const dappRequestSchema = z.object({
  id: z.string().min(1),
  chain: chainSchema,
  method: z.enum(DAPP_METHODS),
  params: z.unknown(),
})

const dappResponseSchema = z.object({
  id: z.string().min(1),
  result: z.unknown().optional(),
  error: errorSchema.optional(),
})

const pendingDappRequestSchema = dappRequestSchema.extend({
  origin: z.string().min(1),
  tabId: z.number().int().nullable(),
  address: z.string(),
  createdAt: z.number(),
})

const sessionMessageSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('get') }),
  z.object({ op: z.literal('set'), key: z.array(byteSchema).min(1) }),
  z.object({ op: z.literal('touch') }),
  z.object({ op: z.literal('clear') }),
])

const sessionReplySchema = z.object({ key: z.array(byteSchema).nullable() })

const approvalMessageSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('get'), id: z.string().min(1) }),
  z.object({
    op: z.literal('answer'),
    id: z.string().min(1),
    result: z.unknown().optional(),
    error: errorSchema.optional(),
  }),
])

const grantSchema = z.object({
  chain: chainSchema,
  origin: z.string().min(1),
  address: z.string().min(1),
  grantedAt: z.number(),
})

const envelopeSchema = z.object({
  channel: z.enum([
    Channel.page,
    Channel.content,
    Channel.dapp,
    Channel.approval,
    Channel.session,
  ]),
  data: z.unknown(),
})

const parseWith =
  <T>(schema: z.ZodType) =>
  (value: unknown): T | null => {
    const parsed = schema.safeParse(value)
    return parsed.success ? (parsed.data as T) : null
  }

export const parseDappRequest = parseWith<DappRequest>(dappRequestSchema)
export const parseDappResponse = parseWith<DappResponse>(dappResponseSchema)
export const parsePendingDappRequest = parseWith<PendingDappRequest>(
  pendingDappRequestSchema
)
export const parseSessionMessage =
  parseWith<SessionMessage>(sessionMessageSchema)
export const parseSessionReply = parseWith<SessionReply>(sessionReplySchema)
export const parseApprovalMessage = parseWith<ApprovalMessage>(
  approvalMessageSchema
)
export const parseGrant = parseWith<Grant>(grantSchema)
export const parseEnvelope = parseWith<ChannelEnvelope<unknown>>(envelopeSchema)
