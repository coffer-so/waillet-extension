import { useEffect, useRef, useState } from 'react'

import { generateId } from 'ai'

import { useAgent } from '@/providers/AgentProvider'
import { useNetwork } from '@/providers/NetworkProvider'
import { useSession } from '@/providers/SessionProvider'
import {
  ChatConflictError,
  createWalletOpen,
  QuotaError,
} from '@/shared/api/queries/chat'
import { LockedError } from '@/shared/lib/errors'
import { WalletUiMismatchError } from '@/shared/lib/walletUi'
import type { WalletUiReply } from '@/shared/lib/walletUi'
import type { ChainId, WalletAddresses } from '@/shared/types/chain'

import { WelcomeCopyDictionary } from '../constants'
import { replyParts } from '../lib/blockParts'
import type { AgentDataPart } from '../lib/createAgentTransport'

export type WelcomeState =
  | { phase: 'idle' }
  | { phase: 'loading'; anchor: string | null }
  | {
      phase: 'ready'
      anchor: string | null
      answer: string
      parts: AgentDataPart[]
    }
  | { phase: 'error'; anchor: string | null; text: string }

type WelcomeResult = {
  session: string
  answer: string
  parts: AgentDataPart[]
}

type WelcomeRequest = {
  view: string
  chain: ChainId
  addresses: WalletAddresses
  ensureSession: () => Promise<string>
  reloadLogin: () => Promise<string>
}

const DEFAULT_RETRY_AFTER_MS = 60_000

const inFlight = new Map<string, Promise<WelcomeResult>>()
const results = new Map<string, WelcomeResult>()
let blockedUntil = 0

export class WelcomeLimitedError extends Error {
  override name = 'WelcomeLimitedError'
}

export const clearWelcomeCache = () => {
  inFlight.clear()
  results.clear()
  blockedUntil = 0
}

const toResult = (
  reply: WalletUiReply,
  addresses: WalletAddresses
): WelcomeResult => ({
  session: reply.session,
  answer: reply.answer,
  parts: replyParts({
    reply,
    message: null,
    addresses,
    receivedAt: Date.now(),
    nextId: generateId,
  }).parts,
})

const openWallet = async (request: WelcomeRequest, relogged = false) => {
  const { chain, addresses, ensureSession, reloadLogin } = request
  const session = await ensureSession()
  try {
    const reply = await createWalletOpen({
      session,
      chain,
      account: addresses[chain],
      locale: 'en',
    })
    return toResult(reply, addresses)
  } catch (error) {
    if (!(error instanceof ChatConflictError) || relogged) throw error
    await reloadLogin()
    return openWallet(request, true)
  }
}

const requestWelcome = (request: WelcomeRequest) => {
  const { view } = request
  const pending = inFlight.get(view)
  if (pending) return pending
  if (Date.now() < blockedUntil)
    return Promise.reject(new WelcomeLimitedError())
  const next = openWallet(request)
    .then((result) => {
      results.set(view, result)
      return result
    })
    .catch((error: unknown) => {
      if (error instanceof QuotaError)
        blockedUntil =
          Date.now() + (error.retryAfterMs ?? DEFAULT_RETRY_AFTER_MS)
      throw error
    })
    .finally(() => {
      if (inFlight.get(view) === next) inFlight.delete(view)
    })
  inFlight.set(view, next)
  return next
}

const errorText = (error: unknown) => {
  if (error instanceof QuotaError || error instanceof WelcomeLimitedError)
    return WelcomeCopyDictionary.limited
  if (error instanceof WalletUiMismatchError)
    return WelcomeCopyDictionary.unverified
  return WelcomeCopyDictionary.unavailable
}

export const useWalletWelcome = (anchor: string | null) => {
  const { ensureSession, reloadLogin, session } = useAgent()
  const { status, addresses } = useSession()
  const { activeChain } = useNetwork()
  const [state, setState] = useState<WelcomeState>({ phase: 'idle' })
  const viewRef = useRef<string | null>(null)
  const sessionRef = useRef(session)
  const inputsRef = useRef({
    addresses,
    activeChain,
    ensureSession,
    reloadLogin,
    anchor,
  })
  const unlocked = status === 'unlocked' && addresses !== null
  const account = addresses?.[activeChain] ?? null
  const view = unlocked && account ? `${activeChain}|${account}` : null

  useEffect(() => {
    sessionRef.current = session
    inputsRef.current = {
      addresses,
      activeChain,
      ensureSession,
      reloadLogin,
      anchor,
    }
  }, [session, addresses, activeChain, ensureSession, reloadLogin, anchor])

  useEffect(() => {
    if (status === 'locked' || status === 'noWallet') clearWelcomeCache()
  }, [status])

  useEffect(() => {
    viewRef.current = view
    const inputs = inputsRef.current
    if (!view || !inputs.addresses) {
      setState({ phase: 'idle' })
      return
    }
    const { anchor: welcomeAnchor } = inputs
    setState({ phase: 'loading', anchor: welcomeAnchor })
    const isCurrent = () => viewRef.current === view
    requestWelcome({
      view,
      chain: inputs.activeChain,
      addresses: inputs.addresses,
      ensureSession: inputs.ensureSession,
      reloadLogin: inputs.reloadLogin,
    }).then(
      (result) => {
        if (!isCurrent()) return
        if (
          sessionRef.current !== null &&
          sessionRef.current !== result.session
        ) {
          setState({ phase: 'idle' })
          return
        }
        setState({
          phase: 'ready',
          anchor: welcomeAnchor,
          answer: result.answer,
          parts: result.parts,
        })
      },
      (error: unknown) => {
        if (!isCurrent()) return
        if (error instanceof LockedError) {
          setState({ phase: 'idle' })
          return
        }
        const cached = results.get(view)
        if (
          cached &&
          (error instanceof QuotaError || error instanceof WelcomeLimitedError)
        ) {
          setState({
            phase: 'ready',
            anchor: welcomeAnchor,
            answer: cached.answer,
            parts: cached.parts,
          })
          return
        }
        setState({
          phase: 'error',
          anchor: welcomeAnchor,
          text: errorText(error),
        })
      }
    )
  }, [view])

  return state
}
