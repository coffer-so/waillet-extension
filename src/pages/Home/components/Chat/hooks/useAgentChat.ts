import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import { useChat } from '@ai-sdk/react'
import { generateId } from 'ai'

import { useAgent } from '@/providers/AgentProvider'
import { useModal } from '@/providers/ModalProvider'
import { useNetwork } from '@/providers/NetworkProvider'
import { useSession } from '@/providers/SessionProvider'
import { sendChatMessage } from '@/shared/api/queries/chat/sendChatMessage'
import { getChainAdapter } from '@/shared/chains'
import { LockedError } from '@/shared/lib/errors'
import { isSameAccount } from '@/shared/lib/walletUi'
import type { ChatReply } from '@/shared/types/agent'
import type { WalletAddresses } from '@/shared/types/chain'
import type { RequestSource } from '@/shared/types/review'

import { SendModal } from '../../SendModal'
import type { AgentMessage } from '../components/MessagePart'
import { ChatCopyDictionary } from '../constants'
import type { BuilderStatus, CardStatus, ChatDraft } from '../constants'
import type { ChatActions } from '../context'
import { replyParts } from '../lib/blockParts'
import type { BuilderRecord, TransactionRecord } from '../lib/blockParts'
import {
  chatErrorCopy,
  createAgentTransport,
} from '../lib/createAgentTransport'
import type { AgentTurn } from '../lib/createAgentTransport'
import { latestTurns } from '../lib/latestTurns'

import { useProposals } from './useProposals'

type Tracked<Record> = Record & { startedAt: number }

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

const withCardStatus = (
  messages: AgentMessage[],
  cardId: string,
  status: CardStatus | BuilderStatus
) =>
  messages.map((message) =>
    message.parts.some((part) => 'id' in part && part.id === cardId)
      ? {
          ...message,
          parts: message.parts.map((part) => {
            if (part.type === 'data-transaction' && part.id === cardId)
              return {
                ...part,
                data: { ...part.data, status: status as CardStatus },
              }
            if (part.type === 'data-builder' && part.id === cardId)
              return {
                ...part,
                data: { ...part.data, status: status as BuilderStatus },
              }
            return part
          }),
        }
      : message
  )

const turnAccount = (
  addresses: WalletAddresses | null,
  chain: AgentTurn['chain']
) => addresses?.[chain] ?? ''

export const useAgentChat = () => {
  const { ensureLogin, ensureSession, setSession, history, session } =
    useAgent()
  const { status: sessionStatus, addresses } = useSession()
  const { activeChain, onChainChange } = useNetwork()
  const { openModal } = useModal()
  const [locked, setLocked] = useState(false)
  const [draft, setDraft] = useState<ChatDraft | null>(null)
  const transactionsRef = useRef(new Map<string, Tracked<TransactionRecord>>())
  const buildersRef = useRef(new Map<string, Tracked<BuilderRecord>>())
  const contextRef = useRef({ activeChain, addresses, session })

  const pendingRef = useRef<{ previous: AgentMessage[] } | null>(null)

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
      const fresh = new Set(
        message.parts.flatMap((part) =>
          part.type === 'data-transaction' && part.id ? [part.id] : []
        )
      )
      if (fresh.size === 0) return
      for (const cardId of transactionsRef.current.keys()) {
        if (fresh.has(cardId)) continue
        transactionsRef.current.delete(cardId)
        setCardStatus(cardId, 'cancelled')
      }
    },
  })
  const { setMessages, sendMessage, clearError, stop } = chat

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

  const setCardStatus = useCallback(
    (cardId: string, status: CardStatus | BuilderStatus) =>
      setMessages((messages) => withCardStatus(messages, cardId, status)),
    [setMessages]
  )

  const proposals = useProposals(notify)
  const { discard } = proposals

  const cancelCards = useCallback(() => {
    discard()
    for (const cardId of transactionsRef.current.keys())
      setCardStatus(cardId, 'cancelled')
    for (const cardId of buildersRef.current.keys())
      setCardStatus(cardId, 'cancelled')
    transactionsRef.current.clear()
    buildersRef.current.clear()
  }, [discard, setCardStatus])

  useEffect(() => {
    setMessages((messages) => [
      ...historyMessages(history),
      ...messages.filter((message) => !message.id.startsWith(HISTORY_PREFIX)),
    ])
  }, [history, setMessages])

  const discardTurn = useCallback(
    (reset = false) => {
      const pending = pendingRef.current
      pendingRef.current = null
      void stop()
      if (reset) setMessages([])
      else if (pending) setMessages(pending.previous)
      cancelCards()
      setDraft(null)
      clearError()
    },
    [stop, setMessages, cancelCards, clearError]
  )

  useLayoutEffect(
    () => onChainChange(() => discardTurn()),
    [onChainChange, discardTurn]
  )

  useLayoutEffect(() => {
    const previous = contextRef.current
    contextRef.current = { activeChain, addresses, session }
    if (
      previous.addresses?.solana !== addresses?.solana ||
      previous.addresses?.avalanche !== addresses?.avalanche ||
      (previous.session !== null && previous.session !== session)
    ) {
      discardTurn(true)
    } else if (previous.activeChain !== activeChain) discardTurn()
  }, [activeChain, addresses, session, discardTurn])

  useLayoutEffect(
    () => () => {
      pendingRef.current = null
      void stop()
      discard()
    },
    [stop, discard]
  )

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
    const account = turnAccount(addresses, chain)
    const startedAt = proposals.begin()
    const isCurrent = (reply: ChatReply) => {
      const current = contextRef.current
      return (
        startedAt === proposals.begin() &&
        current.activeChain === chain &&
        isSameAccount(chain, turnAccount(current.addresses, chain), account) &&
        (current.session === null || current.session === reply.session)
      )
    }
    return {
      chain,
      account,
      evmAddress: chain === 'avalanche' ? addresses?.avalanche : undefined,
      isCurrent,
      extras: (reply) => {
        const current = contextRef.current.addresses
        if (!current) return []
        const built = replyParts({
          reply,
          message,
          addresses: current,
          receivedAt: Date.now(),
          nextId: generateId,
        })
        for (const record of built.transactions)
          transactionsRef.current.set(record.cardId, { ...record, startedAt })
        for (const record of built.builders)
          buildersRef.current.set(record.cardId, { ...record, startedAt })
        return built.parts
      },
    }
  }

  const send = (text: string) => {
    if (
      pendingRef.current ||
      chat.status === 'submitted' ||
      chat.status === 'streaming'
    )
      return false
    const pending = { previous: chat.messages }
    pendingRef.current = pending
    const metadata = startTurn(text)
    const submit = async () => {
      if (pendingRef.current === pending)
        await sendMessage({ text }, { metadata })
    }
    // The popup and side panel share an extension origin. Never queue a
    // delayed send that could run after the user's wallet context changes.
    const attempt = navigator.locks
      ? navigator.locks.request(
          'waillet-chat',
          { ifAvailable: true },
          async (lock) => {
            if (lock) await submit()
            else if (pendingRef.current === pending) {
              prefill(text)
              notify('A reply is in progress in another window.')
            }
          }
        )
      : submit()
    void attempt
      .catch((error) => {
        if (pendingRef.current === pending) fail(error)
      })
      .finally(() => {
        if (pendingRef.current === pending) pendingRef.current = null
      })
    return true
  }

  const onUnlocked = useCallback(() => {
    setLocked(false)
    clearError()
    login()
  }, [clearError, login])

  const reviewTransaction = (cardId: string) => {
    const record = transactionsRef.current.get(cardId)
    if (!record || record.startedAt !== proposals.begin()) return
    const settle = (status: CardStatus) => {
      if (status === 'cancelled' && transactionsRef.current.has(cardId)) {
        setCardStatus(cardId, 'ready')
        return
      }
      transactionsRef.current.delete(cardId)
      setCardStatus(cardId, status)
    }
    if (Date.now() >= record.expiresAtMs) {
      transactionsRef.current.delete(cardId)
      setCardStatus(cardId, 'expired')
      notify(ChatCopyDictionary.expired)
      return
    }
    proposals.enqueue(record.requests, record.startedAt, {
      onStatus: settle,
      expiresAtMs: record.expiresAtMs,
    })
  }

  const openBuilder = (cardId: string) => {
    const record = buildersRef.current.get(cardId)
    const current = contextRef.current.addresses
    if (!record || !current || record.startedAt !== proposals.begin()) return
    if (record.intent === null) {
      openModal(SendModal, {
        chain: record.chain,
        address: current[record.chain],
        prefill: record.prefill,
      })
      return
    }
    const source: RequestSource = {
      type: 'agent',
      chatSession: contextRef.current.session ?? '',
    }
    getChainAdapter(record.chain)
      .buildAction(record.intent, current[record.chain])
      .then((requests) => {
        proposals.enqueue(
          requests.map((request) => ({ ...request, source })),
          record.startedAt,
          {
            onStatus: (status) => {
              if (status === 'signed' || status === 'failed')
                setCardStatus(cardId, status)
            },
          }
        )
      })
      .catch((error: unknown) => {
        if (record.startedAt !== proposals.begin()) return
        const detail =
          error instanceof Error && error.message ? ` ${error.message}` : ''
        notify(`${ChatCopyDictionary.buildFailed}${detail}`)
      })
  }

  const prefill = useCallback((text: string) => {
    setDraft((previous) => ({ id: (previous?.id ?? 0) + 1, text }))
  }, [])

  const actions: ChatActions = {
    prefill,
    reviewTransaction,
    openBuilder,
  }

  const visible = useMemo(() => latestTurns(chat.messages), [chat.messages])
  const last = chat.messages.at(-1)
  const lastMessageId =
    last && !last.id.startsWith(HISTORY_PREFIX) ? last.id : null

  const slotAfter = (anchor: string | null) => {
    const offset = chat.messages.length - visible.length
    const position =
      anchor === null
        ? chat.messages.findLastIndex((message) =>
            message.id.startsWith(HISTORY_PREFIX)
          ) + 1
        : chat.messages.findIndex((message) => message.id === anchor) + 1
    if (anchor !== null && position === 0) return null
    if (position < offset) return null
    return position - offset
  }

  return {
    data: visible,
    lastMessageId,
    slotAfter,
    status: chat.status,
    loading: chat.status === 'submitted' || chat.status === 'streaming',
    error: chat.error ?? null,
    locked,
    draft,
    actions,
    send,
    onUnlocked,
  }
}
