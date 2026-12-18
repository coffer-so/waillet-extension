import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import { useChat } from '@ai-sdk/react'
import { useQueryClient } from '@tanstack/react-query'
import { generateId } from 'ai'

import { useAgent } from '@/providers/AgentProvider'
import { useModal } from '@/providers/ModalProvider'
import { useNetwork } from '@/providers/NetworkProvider'
import { useSession } from '@/providers/SessionProvider'
import {
  ChatConflictError,
  validateChatMessage,
} from '@/shared/api/queries/chat'
import { sendChatMessage } from '@/shared/api/queries/chat/sendChatMessage'
import { getChainAdapter } from '@/shared/chains'
import { attachLocalReview } from '@/shared/chains/localReview'
import { LockedError } from '@/shared/lib/errors'
import { isSameAccount } from '@/shared/lib/walletUi'
import type { ChatReply } from '@/shared/types/agent'
import type { BalancesResult, WalletAddresses } from '@/shared/types/chain'
import type { RequestSource } from '@/shared/types/review'

import { SendModal } from '../../SendModal'
import type { AgentMessage } from '../components/MessagePart'
import { ChatCopyDictionary } from '../constants'
import type { BuilderStatus, CardStatus, ChatDraft } from '../constants'
import type { ChatActions } from '../context'
import {
  intentSummary,
  replyParts,
  resolveBuilderIntent,
} from '../lib/blockParts'
import type { BuilderRecord, TransactionRecord } from '../lib/blockParts'
import {
  chatErrorCopy,
  createAgentTransport,
} from '../lib/createAgentTransport'
import type { AgentTurn } from '../lib/createAgentTransport'
import { latestTurns } from '../lib/latestTurns'
import { sendPrefillSource } from '../lib/sendPrefill'
import type { SendTurn } from '../lib/sendPrefill'

import { useProposals } from './useProposals'

type Tracked<Record> = Record & { startedAt: number; turnId?: string }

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
  const queryClient = useQueryClient()
  const { ensureLogin, ensureSession, reloadLogin, history, session } =
    useAgent()
  const { status: sessionStatus, addresses } = useSession()
  const { activeChain, onChainChange } = useNetwork()
  const { openModal } = useModal()
  const [locked, setLocked] = useState(false)
  const [draft, setDraft] = useState<ChatDraft | null>(null)
  const transactionsRef = useRef(new Map<string, Tracked<TransactionRecord>>())
  const buildersRef = useRef(new Map<string, Tracked<BuilderRecord>>())
  const building = useRef<BuilderRecord | null>(null)
  const contextRef = useRef({ activeChain, addresses, session })
  // The last user turn that got a reply in this live view; never history.
  const lastTurnRef = useRef<SendTurn | null>(null)

  const pendingRef = useRef<{ previous: AgentMessage[] } | null>(null)
  const [conflict, setConflict] = useState<AbortSignal | null>(null)
  const handledConflict = useRef<AbortSignal | null>(null)

  const transport = useMemo(
    () =>
      createAgentTransport({
        send: async (params) => {
          try {
            return await sendChatMessage({ ensureSession, reloadLogin }, params)
          } catch (error) {
            if (error instanceof ChatConflictError && params.signal)
              setConflict(params.signal)
            throw error
          }
        },
      }),
    [ensureSession, reloadLogin]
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
    building.current = null
  }, [discard, setCardStatus])

  // A login refresh in the same session returns turns this view already shows.
  // Load server history only into a view without live turns; a new session
  // clears the view first (see the session effect below).
  useEffect(() => {
    setMessages((messages) => {
      const live = messages.filter(
        (message) => !message.id.startsWith(HISTORY_PREFIX)
      )
      if (live.some((message) => message.role === 'user')) return messages
      return [...historyMessages(history), ...live]
    })
  }, [history, setMessages])

  // A 409 refreshes the same chat. Once its notice finishes streaming,
  // replace stale local approvals and turns with the authoritative history.
  useEffect(() => {
    if (
      !conflict ||
      handledConflict.current === conflict ||
      chat.status !== 'ready'
    )
      return
    handledConflict.current = conflict
    if (conflict.aborted) return
    cancelCards()
    lastTurnRef.current = null
    setMessages((messages) => {
      const notice = messages.at(-1)
      const fresh = historyMessages(history)
      return notice?.parts.some((part) => part.type === 'data-notice')
        ? [...fresh, notice]
        : fresh
    })
  }, [conflict, chat.status, history, cancelCards, setMessages])

  const discardTurn = useCallback(
    (reset = false) => {
      const pending = pendingRef.current
      pendingRef.current = null
      void stop()
      if (reset) setMessages([])
      else if (pending) setMessages(pending.previous)
      cancelCards()
      lastTurnRef.current = null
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
    const turnId = generateId()
    const session = contextRef.current.session
    const previousTurn = lastTurnRef.current
    lastTurnRef.current = null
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
      canRetry: () =>
        startedAt === proposals.begin() &&
        contextRef.current.activeChain === chain &&
        contextRef.current.session === session &&
        isSameAccount(
          chain,
          turnAccount(contextRef.current.addresses, chain),
          account
        ),
      evmAddress: chain === 'avalanche' ? addresses?.avalanche : undefined,
      isCurrent,
      extras: (reply) => {
        const current = contextRef.current.addresses
        if (!current) return []
        const turn: SendTurn = {
          text: message,
          chain,
          account,
          session: reply.session,
        }
        const sendMessage = sendPrefillSource(message, turn, previousTurn)
        lastTurnRef.current = turn
        const built = replyParts({
          balances:
            chain === 'solana'
              ? (queryClient.getQueryData<BalancesResult>([
                  'balances',
                  chain,
                  current.solana,
                ]) ?? null)
              : null,
          reply,
          message,
          sendMessage,
          addresses: current,
          receivedAt: Date.now(),
          nextId: generateId,
        })
        for (const record of built.transactions)
          transactionsRef.current.set(record.cardId, { ...record, startedAt })
        for (const record of built.builders)
          buildersRef.current.set(record.cardId, {
            ...record,
            startedAt,
            turnId,
          })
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
    try {
      validateChatMessage(text)
    } catch (error) {
      fail(error)
      return false
    }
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
    if (
      !record ||
      building.current ||
      proposals.busy() ||
      record.startedAt !== proposals.begin()
    )
      return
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

  const openBuilder = (cardId: string, amount?: string) => {
    const record = buildersRef.current.get(cardId)
    const current = contextRef.current.addresses
    if (
      !record ||
      !current ||
      building.current ||
      proposals.busy() ||
      record.startedAt !== proposals.begin()
    )
      return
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
    const intent = resolveBuilderIntent(record, amount)
    if (!intent) return
    const expiresAtMs = Date.now() + 60_000
    building.current = record
    setCardStatus(cardId, 'building')
    getChainAdapter(record.chain)
      .buildAction(intent, current[record.chain])
      .then((requests) => {
        if (
          building.current !== record ||
          record.startedAt !== proposals.begin() ||
          buildersRef.current.get(cardId) !== record
        )
          return
        if (!requests.length) throw new Error('No transaction prepared.')
        for (const [index, request] of requests.entries()) {
          request.source = source
          attachLocalReview(
            request,
            intent,
            intentSummary(intent),
            index + 1,
            requests.length
          )
          if (request.kind === 'evm.transaction')
            Object.freeze(request.transaction)
          Object.freeze(request)
        }
        proposals.enqueue(requests, record.startedAt, {
          expiresAtMs,
          onStatus: (status) => {
            if (building.current !== record) return
            building.current = null
            buildersRef.current.delete(cardId)
            // Alternative venues from a single turn represent one trade.
            // Even an unknown confirmation can mean a transaction landed.
            if (status === 'signed' && intent.op === 'swap' && record.turnId) {
              for (const [id, other] of buildersRef.current) {
                if (
                  other.turnId === record.turnId &&
                  other.intent?.op === 'swap'
                ) {
                  buildersRef.current.delete(id)
                  setCardStatus(id, 'cancelled')
                }
              }
            }
            setCardStatus(
              cardId,
              status === 'signed' ||
                status === 'partial' ||
                status === 'failed' ||
                status === 'rejected'
                ? status
                : 'cancelled'
            )
          },
        })
      })
      .catch((error: unknown) => {
        if (
          record.startedAt !== proposals.begin() ||
          building.current !== record
        )
          return
        building.current = null
        setCardStatus(cardId, 'available')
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
