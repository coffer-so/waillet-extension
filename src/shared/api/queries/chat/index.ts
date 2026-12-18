import type { ChatReply, ResetReply } from '@/shared/types/agent'

import { agentApi, AgentApiError } from '../../instances/agent'
import { ApiRoutes } from '../../routes'

import type { ChatMessageParams } from './types'

export type * from './types'

export const MAX_MESSAGE_LENGTH = 1024

export const ChatErrorDictionary = {
  conflict: 'Chat was reset',
  quota: 'Chat limit reached. Try again later.',
  tooLong: `Message is longer than ${MAX_MESSAGE_LENGTH} characters`,
  empty: 'Message is empty',
} as const satisfies Record<string, string>

export class ChatConflictError extends Error {
  override name = 'ChatConflictError'
  constructor(message: string = ChatErrorDictionary.conflict) {
    super(message)
  }
}

export class QuotaError extends Error {
  override name = 'QuotaError'
  constructor(message: string = ChatErrorDictionary.quota) {
    super(message)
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

const toChatError = (error: unknown) => {
  if (error instanceof AgentApiError && error.status === 409) {
    return new ChatConflictError()
  }
  if (error instanceof AgentApiError && error.status === 429) {
    return new QuotaError()
  }
  return error
}

export const createChatMessage = async (params: ChatMessageParams) => {
  const { session, chain, evm_address } = params
  const message = params.message.trim()
  if (message.length === 0) throw new EmptyMessageError()
  if (message.length > MAX_MESSAGE_LENGTH) throw new MessageTooLongError()
  const body =
    chain === 'avalanche'
      ? { session, message, chain, evm_address }
      : { session, message, chain }
  try {
    const { data } = await agentApi.post<ChatReply>(ApiRoutes.chat, body)
    return data
  } catch (error) {
    throw toChatError(error)
  }
}

export const createReset = async () => {
  try {
    const { data } = await agentApi.post<ResetReply>(ApiRoutes.reset)
    return data
  } catch (error) {
    throw toChatError(error)
  }
}
