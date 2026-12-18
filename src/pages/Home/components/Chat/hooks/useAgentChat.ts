import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useAgent } from '@/providers/AgentProvider'
import { useSession } from '@/providers/SessionProvider'
import {
  ChatConflictError,
  EmptyMessageError,
  MessageTooLongError,
  QuotaError,
} from '@/shared/api/queries/chat'
import {
  useChatMutation,
  useResetChatMutation,
} from '@/shared/api/queries/chat/hooks'
import { LockedError } from '@/shared/lib/errors'
import type { ChatReply } from '@/shared/types/agent'
import type { ChainId, EvmAddress } from '@/shared/types/chain'

import { ChatCopyDictionary } from '../constants'
import type { ChatEntry, ChatEntryRole } from '../constants'
import { latestTurns } from '../lib/latestTurns'

const historyEntries = (history: [string, string][]): ChatEntry[] =>
  history.flatMap(([question, answer], index) => [
    { id: `history-${index}-user`, role: 'user', text: question },
    { id: `history-${index}-agent`, role: 'agent', text: answer },
  ])

const shownErrors = [
  ChatConflictError,
  QuotaError,
  MessageTooLongError,
  EmptyMessageError,
]

const errorNotice = (error: unknown) =>
  shownErrors.some((type) => error instanceof type) && error instanceof Error
    ? error.message
    : ChatCopyDictionary.unavailable

export const useAgentChat = () => {
  const { ensureLogin, history } = useAgent()
  const { status } = useSession()
  const chat = useChatMutation()
  const resetChat = useResetChatMutation()
  const [local, setLocal] = useState<ChatEntry[]>([])
  const [clearedHistory, setClearedHistory] = useState<
    [string, string][] | null
  >(null)
  const [locked, setLocked] = useState(false)
  const lastId = useRef(0)

  const append = useCallback(
    (role: ChatEntryRole, text: string, href?: string) => {
      lastId.current += 1
      const entry: ChatEntry = { id: `local-${lastId.current}`, role, text }
      setLocal((entries) => [...entries, href ? { ...entry, href } : entry])
    },
    []
  )

  const fail = useCallback(
    (error: unknown) => {
      if (error instanceof LockedError) {
        setLocked(true)
        return
      }
      append('notice', errorNotice(error))
    },
    [append]
  )

  const login = useCallback(() => {
    ensureLogin().catch(fail)
  }, [ensureLogin, fail])

  useEffect(() => {
    if (status === 'unlocked') login()
  }, [status, login])

  const send = useCallback(
    async (
      message: string,
      chain: ChainId,
      evmAddress: EvmAddress | undefined
    ): Promise<ChatReply | null> => {
      append('user', message)
      try {
        const reply = await chat.send({ message, chain, evmAddress })
        append('agent', reply.answer)
        return reply
      } catch (error) {
        fail(error)
        return null
      }
    },
    [append, chat, fail]
  )

  const newChat = useCallback(async () => {
    try {
      await resetChat.reset()
    } catch (error) {
      fail(error)
      return false
    }
    setLocal([])
    setClearedHistory(history)
    return true
  }, [fail, history, resetChat])

  const notify = useCallback(
    (text: string, href?: string) => append('notice', text, href),
    [append]
  )

  const onUnlocked = useCallback(() => {
    setLocked(false)
    login()
  }, [login])

  const entries = useMemo(
    () =>
      latestTurns([
        ...(clearedHistory === history ? [] : historyEntries(history)),
        ...local,
      ]),
    [clearedHistory, history, local]
  )

  return {
    data: entries,
    loading: chat.loading || resetChat.loading,
    error: chat.error ?? resetChat.error,
    locked,
    send,
    newChat,
    notify,
    onUnlocked,
  }
}
