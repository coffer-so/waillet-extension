import { createUIMessageStream, generateId } from 'ai'
import type {
  ChatTransport,
  DataUIPart,
  UIMessageChunk,
  UIMessageStreamWriter,
} from 'ai'

import {
  ChatConflictError,
  EmptyMessageError,
  MessageTooLongError,
  QuotaError,
  SensitiveMessageError,
} from '@/shared/api/queries/chat'
import type { SendChatParams } from '@/shared/api/queries/chat'
import { LockedError } from '@/shared/lib/errors'
import { WalletUiMismatchError } from '@/shared/lib/walletUi'
import type { ChatReply } from '@/shared/types/agent'
import type { ChainId, EvmAddress } from '@/shared/types/chain'

import type { AgentDataTypes, AgentMessage } from '../components/MessagePart'
import { ChatCopyDictionary } from '../constants'

export type AgentDataPart = DataUIPart<AgentDataTypes>

export type AgentTurn = {
  chain: ChainId
  account: string
  evmAddress?: EvmAddress
  isCurrent: (reply: ChatReply) => boolean
  canRetry?: () => boolean
  extras: (reply: ChatReply) => AgentDataPart[]
}

export type AgentTransportDeps = {
  send: (params: SendChatParams) => Promise<ChatReply>
  reducedMotion?: () => boolean
  delayMs?: number
}

const STREAM_DELAY_MS = 30
const WORDS_PER_CHUNK = 2
const MAX_STEPS = 80

const shownErrors = [
  SensitiveMessageError,
  ChatConflictError,
  QuotaError,
  MessageTooLongError,
  EmptyMessageError,
]

export const chatErrorCopy = (error: unknown) => {
  if (
    error instanceof QuotaError &&
    error.retryAfterMs &&
    error.retryAfterMs > 0
  )
    return `Chat limit reached. Try again in ${Math.ceil(error.retryAfterMs / 1000)}s.`
  if (error instanceof WalletUiMismatchError)
    return ChatCopyDictionary.unverifiedReply
  return shownErrors.some((type) => error instanceof type) &&
    error instanceof Error
    ? error.message
    : ChatCopyDictionary.unavailable
}

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

export const splitIntoChunks = (text: string) => {
  const words = text.match(/\s*\S+\s*/g) ?? (text ? [text] : [])
  const size = Math.max(WORDS_PER_CHUNK, Math.ceil(words.length / MAX_STEPS))
  const chunks: string[] = []
  for (let index = 0; index < words.length; index += size) {
    chunks.push(words.slice(index, index + size).join(''))
  }
  return chunks
}

const wait = (ms: number, signal: AbortSignal | undefined) =>
  new Promise<void>((resolve) => {
    if (signal?.aborted) {
      resolve()
      return
    }
    const done = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', done)
      resolve()
    }
    const timer = setTimeout(done, ms)
    signal?.addEventListener('abort', done)
  })

const lastUserText = (messages: AgentMessage[]) => {
  const message = messages.findLast((item) => item.role === 'user')
  if (!message) return ''
  return message.parts
    .flatMap((part) => (part.type === 'text' ? [part.text] : []))
    .join('')
}

export const toTurn = (metadata: unknown): AgentTurn => {
  if (
    typeof metadata === 'object' &&
    metadata !== null &&
    'chain' in metadata &&
    'account' in metadata &&
    'isCurrent' in metadata &&
    'extras' in metadata
  ) {
    return metadata as AgentTurn
  }
  throw new Error('The chat turn has no wallet context')
}

export const noticePart = (text: string): AgentDataPart => ({
  type: 'data-notice',
  data: { text, href: null },
})

const replyExtras = (turn: AgentTurn, reply: ChatReply) => {
  try {
    return turn.extras(reply)
  } catch {
    return [noticePart(ChatCopyDictionary.buildFailed)]
  }
}

type Writer = UIMessageStreamWriter<AgentMessage>

export const createAgentTransport = (
  deps: AgentTransportDeps
): ChatTransport<AgentMessage> => {
  const {
    send,
    reducedMotion = prefersReducedMotion,
    delayMs = STREAM_DELAY_MS,
  } = deps

  const writeText = async (
    writer: Writer,
    text: string,
    signal: AbortSignal | undefined
  ) => {
    if (text === '') return
    const id = generateId()
    writer.write({ type: 'text-start', id })
    if (reducedMotion()) {
      writer.write({ type: 'text-delta', id, delta: text })
    } else {
      const chunks = splitIntoChunks(text)
      for (const [index, delta] of chunks.entries()) {
        if (signal?.aborted) break
        if (index > 0) await wait(delayMs, signal)
        if (signal?.aborted) break
        writer.write({ type: 'text-delta', id, delta })
      }
    }
    writer.write({ type: 'text-end', id })
  }

  const streamOf = (
    run: (writer: Writer) => Promise<void> | void
  ): ReadableStream<UIMessageChunk> =>
    createUIMessageStream<AgentMessage>({
      execute: async ({ writer }) => {
        writer.write({ type: 'start' })
        await run(writer)
        writer.write({ type: 'finish' })
      },
      onError: chatErrorCopy,
    })

  const sendMessages: ChatTransport<AgentMessage>['sendMessages'] = async (
    options
  ) => {
    const { messages, abortSignal, metadata } = options
    const message = lastUserText(messages)
    const turn = toTurn(metadata)
    let reply: ChatReply
    try {
      abortSignal?.throwIfAborted()
      const request = () =>
        send({
          signal: abortSignal,
          message,
          chain: turn.chain,
          account: turn.account,
          evmAddress: turn.evmAddress,
        })
      try {
        reply = await request()
      } catch (error) {
        // Only a short, explicit rejection is safe to retry. Never replay a
        // timeout or an accepted turn, or carry one into another wallet.
        const delay = error instanceof QuotaError ? error.retryAfterMs : null
        if (!delay || delay < 0 || delay > 2000 || !turn.canRetry?.())
          throw error
        await wait(delay, abortSignal)
        abortSignal?.throwIfAborted()
        if (!turn.canRetry()) throw new ChatConflictError()
        reply = await request()
      }
    } catch (error) {
      abortSignal?.throwIfAborted()
      if (error instanceof LockedError) throw error
      return streamOf((writer) =>
        writer.write(noticePart(chatErrorCopy(error)))
      )
    }
    abortSignal?.throwIfAborted()
    if (!turn.isCurrent(reply))
      return streamOf((writer) =>
        writer.write(noticePart(ChatCopyDictionary.staleReply))
      )
    return streamOf(async (writer) => {
      await writeText(writer, reply.answer, abortSignal)
      if (abortSignal?.aborted || !turn.isCurrent(reply)) return
      for (const part of replyExtras(turn, reply)) writer.write(part)
    })
  }

  return {
    sendMessages,
    reconnectToStream: async () => null,
  }
}
