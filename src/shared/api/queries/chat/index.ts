import {
  parseWalletUiReply,
  STORAGE_VERSION,
  WALLET_UI_VERSION,
} from '@/shared/lib/walletUi'
import type { ResetReply } from '@/shared/types/agent'

import { agentApi, AgentApiError } from '../../instances/agent'
import { ApiRoutes } from '../../routes'

import { containsSensitiveMaterial } from './sensitive'
import type { ChatMessageParams, WalletOpenParams } from './types'

export type * from './types'

export const MAX_MESSAGE_LENGTH = 1024

export const ChatErrorDictionary = {
  conflict: 'Chat changed. Check the latest reply before trying again.',
  quota: 'Chat limit reached. Try again later.',
  tooLong: `Message is longer than ${MAX_MESSAGE_LENGTH} characters`,
  empty: 'Message is empty',
  sensitive:
    'Message blocked locally. Remove recovery words, private keys or credentials.',
} as const satisfies Record<string, string>

export class ChatConflictError extends Error {
  override name = 'ChatConflictError'
  constructor(message: string = ChatErrorDictionary.conflict) {
    super(message)
  }
}

export class QuotaError extends Error {
  override name = 'QuotaError'
  readonly retryAfterMs: number | null
  constructor(
    message: string = ChatErrorDictionary.quota,
    retryAfterMs: number | null = null
  ) {
    super(message)
    this.retryAfterMs = retryAfterMs
  }
}

export class MessageTooLongError extends Error {
  override name = 'MessageTooLongError'
  constructor(message: string = ChatErrorDictionary.tooLong) {
    super(message)
  }
}

export class EmptyMessageError extends Error {
  override name = 'EmptyMessageError'
  constructor(message: string = ChatErrorDictionary.empty) {
    super(message)
  }
}

export class SensitiveMessageError extends Error {
  override name = 'SensitiveMessageError'
  constructor() {
    super(ChatErrorDictionary.sensitive)
  }
}

export const validateChatMessage = (text: string) => {
  const message = text.trim()
  if (message.length === 0) throw new EmptyMessageError()
  if (message.length > MAX_MESSAGE_LENGTH) throw new MessageTooLongError()
  if (containsSensitiveMaterial(message)) throw new SensitiveMessageError()
  return message
}

const toChatError = (error: unknown) => {
  if (error instanceof AgentApiError && error.status === 409) {
    return new ChatConflictError()
  }
  if (error instanceof AgentApiError && error.status === 429) {
    return new QuotaError(ChatErrorDictionary.quota, error.retryAfterMs)
  }
  return error
}

const postChat = async (body: object, signal?: AbortSignal) => {
  try {
    const { data } = await agentApi.post<unknown>(ApiRoutes.chat, body, {
      signal,
    })
    return data
  } catch (error) {
    throw toChatError(error)
  }
}

export const createChatMessage = async (params: ChatMessageParams) => {
  const { session, chain, account, evm_address } = params
  const message = validateChatMessage(params.message)
  const body =
    chain === 'avalanche'
      ? {
          session,
          message,
          chain,
          evm_address,
          avalancheActions: 1,
          uiVersion: WALLET_UI_VERSION,
        }
      : { session, message, chain, uiVersion: WALLET_UI_VERSION }
  const data = await postChat(body, params.signal)
  return parseWalletUiReply(data, { session, chain, account, kind: 'message' })
}

export const createWalletOpen = async (params: WalletOpenParams) => {
  const { session, chain, account, locale } = params
  const base = {
    event: 'wallet_open',
    session,
    uiVersion: WALLET_UI_VERSION,
    storageVersion: STORAGE_VERSION,
    chain,
    locale,
  }
  const body =
    chain === 'avalanche'
      ? { ...base, evm_address: account, avalancheActions: 1 }
      : base
  const data = await postChat(body)
  return parseWalletUiReply(data, { session, chain, account, kind: 'open' })
}

export const createReset = async (signal?: AbortSignal) => {
  try {
    const { data } = await agentApi.post<ResetReply>(
      ApiRoutes.reset,
      undefined,
      { signal }
    )
    return data
  } catch (error) {
    throw toChatError(error)
  }
}
