import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useChat } from '@ai-sdk/react'
import { generateId } from 'ai'

import { useAgent } from '@/providers/AgentProvider'
import { useNetwork } from '@/providers/NetworkProvider'
import { useSession } from '@/providers/SessionProvider'
import { sendChatMessage } from '@/shared/api/queries/chat/sendChatMessage'
import { LockedError } from '@/shared/lib/errors'
import type { SignRequest } from '@/shared/types/review'

import type { AgentMessage } from '../components/MessagePart'
import type { ProposalStatus } from '../constants'
import { buildProposals } from '../lib/buildProposals'
import {
  chatErrorCopy,
  createAgentTransport,
  noticePart,
} from '../lib/createAgentTransport'
import type { AgentTurn } from '../lib/createAgentTransport'
import { latestTurns } from '../lib/latestTurns'

import { useProposals } from './useProposals'

type PendingProposal = {
  requests: SignRequest[]
  startedAt: number
}

const HISTORY_PREFIX = 'history-'

const historyMessages = (history: [string, string][]): AgentMessage[] =>
  history.flatMap(([question, answer], index) => [
    {
      id: `${HISTORY_PREFIX}${index}-user`,
      role: 'user',
      parts: [{ type: 'text', text: question }],
    },
    {
      id: `${HISTORY_PREFIX}${index}-agent`,
      role: 'assistant',
      parts: [{ type: 'text', text: answer }],
    },
  ])

const withProposalStatus = (
  messages: AgentMessage[],
  id: string,
  status: ProposalStatus
) =>
  messages.map((message) =>
    message.parts.some(
      (part) => part.type === 'data-proposal' && part.id === id
    )
      ? {
          ...message,
          parts: message.parts.map((part) =>
            part.type === 'data-proposal' && part.id === id
              ? { ...part, data: { ...part.data, status } }
              : part
          ),
        }
      : message
  )

export const useAgentChat = () => {
  const { ensureLogin, ensureSession, setSession, history } = useAgent()
  const { status: sessionStatus, addresses } = useSession()
  const { activeChain, onChainChange } = useNetwork()
  const [locked, setLocked] = useState(false)
  const pendingRef = useRef(new Map<string, PendingProposal>())

  const transport = useMemo(
    () =>
      createAgentTransport({
        send: (params) =>
          sendChatMessage({ ensureSession, setSession }, params),
      }),
    [ensureSession, setSession]
  )

  const chat = useChat<AgentMessage>({
    transport,
    messages: historyMessages(history),
    onError: (error) => {
      if (error instanceof LockedError) {
        setLocked(true)
        return
      }
      notify(chatErrorCopy(error))
    },
    onFinish: ({ message, isAbort, isError }) => {
      if (isAbort || isError) return
      for (const part of message.parts) {
        if (part.type !== 'data-proposal' || !part.id) continue
        const pending = pendingRef.current.get(part.id)
        if (!pending) continue
        pendingRef.current.delete(part.id)
        const id = part.id
        proposals.enqueue(pending.requests, pending.startedAt, (status) =>
          setProposalStatus(id, status)
        )
      }
    },
  })
  const { setMessages, sendMessage, clearError } = chat

  const notify = useCallback(
    (text: string, href?: string) =>
      setMessages((messages) => [
        ...messages,
        {
          id: `notice-${generateId()}`,
          role: 'assistant',
          parts: [{ type: 'data-notice', data: { text, href: href ?? null } }],
        },
      ]),
    [setMessages]
  )

  const setProposalStatus = useCallback(
    (id: string, status: ProposalStatus) =>
      setMessages((messages) => withProposalStatus(messages, id, status)),
    [setMessages]
  )

  const proposals = useProposals(notify)
  const { discard } = proposals

  useEffect(() => {
    setMessages((messages) => [
      ...historyMessages(history),
      ...messages.filter((message) => !message.id.startsWith(HISTORY_PREFIX)),
    ])
  }, [history, setMessages])

  useEffect(() => onChainChange(() => discard()), [onChainChange, discard])

  useEffect(() => {
    discard()
  }, [addresses?.solana, addresses?.avalanche, discard])

  const fail = useCallback(
    (error: unknown) => {
      if (error instanceof LockedError) {
        setLocked(true)
        return
      }
      notify(chatErrorCopy(error))
    },
    [notify]
  )

  const login = useCallback(() => {
    ensureLogin().catch(fail)
  }, [ensureLogin, fail])

  useEffect(() => {
    if (sessionStatus === 'unlocked') login()
  }, [sessionStatus, login])

  const startTurn = (message: string): AgentTurn => {
    const chain = activeChain
    const startedAt = proposals.begin()
    return {
      chain,
      evmAddress: chain === 'avalanche' ? addresses?.avalanche : undefined,
      extras: async (reply) => {
        if (!addresses) return []
        const built = await buildProposals(reply, message, addresses)
        if (startedAt !== proposals.begin()) return []
        if ('notice' in built) return [noticePart(built.notice)]
        if (!built.summary || built.requests.length === 0) return []
        const id = `proposal-${generateId()}`
        pendingRef.current.set(id, { requests: built.requests, startedAt })
        return [
          {
            type: 'data-proposal',
            id,
            data: { ...built.summary, status: 'pending' },
          },
        ]
      },
    }
  }

  const send = (text: string) => {
    void sendMessage({ text }, { metadata: startTurn(text) })
  }

  const onUnlocked = useCallback(() => {
    setLocked(false)
    clearError()
    login()
  }, [clearError, login])

  const visible = useMemo(() => latestTurns(chat.messages), [chat.messages])

  return {
    data: visible,
    status: chat.status,
    loading: chat.status === 'submitted' || chat.status === 'streaming',
    error: chat.error ?? null,
    locked,
    send,
    onUnlocked,
  }
}
