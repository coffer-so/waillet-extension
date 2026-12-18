import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'

import { ed25519 } from '@noble/curves/ed25519.js'
import { browser } from 'wxt/browser'

import { setAgentToken, setReloginHandler } from '@/shared/api/instances/agent'
import {
  AuthRequiredError,
  getDeviceId,
  login,
} from '@/shared/api/queries/auth'
import { StorageKeys } from '@/shared/lib/messaging/storageKeys'
import { SESSION_LOCKED } from '@/shared/lib/session/events'
import { withKeys } from '@/shared/lib/session/withKeys'
import type { WalletAddresses } from '@/shared/types/chain'

import { AgentContext } from './AgentContext'
import type { AgentContextValue } from './AgentContext'

type Props = { children: ReactNode }

type AgentState = {
  token: string | null
  address: string | null
  session: string | null
  history: [string, string][]
  issuedAt: number
}

const TOKEN_MAX_AGE_MS = 14 * 60_000
// The backend keeps the latest 24 question/answer pairs per chat.
const MAX_HISTORY_PAIRS = 24

const emptyState: AgentState = {
  token: null,
  address: null,
  session: null,
  history: [],
  issuedAt: 0,
}

const readSolanaAddress = async () => {
  const stored = await browser.storage.local.get(StorageKeys.addresses)
  const addresses = stored[StorageKeys.addresses] as
    Partial<WalletAddresses> | undefined
  if (!addresses?.solana) throw new AuthRequiredError('No wallet address')
  return addresses.solana
}

// Accept only well-formed [question, answer] pairs, so an answer can never be
// rendered or counted as a user turn.
const toHistory = (value: unknown): [string, string][] =>
  Array.isArray(value)
    ? value
        .filter(
          (pair): pair is [string, string] =>
            Array.isArray(pair) &&
            pair.length === 2 &&
            typeof pair[0] === 'string' &&
            typeof pair[1] === 'string'
        )
        .slice(-MAX_HISTORY_PAIRS)
        .map(([question, answer]) => [question, answer])
    : []

const signWithWallet = (bytes: Uint8Array) =>
  withKeys(async (keys) => {
    const seed = keys.solana.secretKey.slice(0, 32)
    try {
      return ed25519.sign(bytes, seed)
    } finally {
      seed.fill(0)
    }
  })

export const AgentProvider = (props: Props) => {
  const { children } = props
  const [state, setState] = useState<AgentState>(emptyState)
  const stateRef = useRef<AgentState>(emptyState)
  const pendingRef = useRef<Promise<string> | null>(null)
  const generationRef = useRef(0)

  const commit = useCallback((next: AgentState) => {
    stateRef.current = next
    setAgentToken(next.token)
    setState(next)
  }, [])

  const runLogin = useCallback(() => {
    if (pendingRef.current) return pendingRef.current
    const generation = generationRef.current
    const pending = (async () => {
      const address = await readSolanaAddress()
      const device = await getDeviceId()
      const reply = await login({ address, device, sign: signWithWallet })
      // Never bind a token or chat to a wallet that is no longer active.
      if (
        generation !== generationRef.current ||
        (await readSolanaAddress()) !== address ||
        generation !== generationRef.current
      )
        throw new AuthRequiredError()
      commit({
        token: reply.token,
        address,
        session: reply.session,
        history: toHistory(reply.history),
        issuedAt: Date.now(),
      })
      return reply.token
    })().finally(() => {
      if (pendingRef.current === pending) pendingRef.current = null
    })
    pendingRef.current = pending
    return pending
  }, [commit])

  const ensureLogin = useCallback(async () => {
    const { token, issuedAt } = stateRef.current
    if (token && Date.now() - issuedAt < TOKEN_MAX_AGE_MS) return token
    return runLogin()
  }, [runLogin])

  const reloadLogin = useCallback(() => {
    generationRef.current += 1
    pendingRef.current = null
    return runLogin()
  }, [runLogin])

  const ensureSession = useCallback(async () => {
    await ensureLogin()
    const { session } = stateRef.current
    if (!session) throw new AuthRequiredError()
    return session
  }, [ensureLogin])

  // A different session is a new chat: drop the old history so it cannot be
  // shown again. Ignore a late reply after logout or a wallet switch.
  const setSession = useCallback(
    (session: string) => {
      const current = stateRef.current
      if (!current.token || current.session === session) return
      commit({ ...current, session, history: [] })
    },
    [commit]
  )

  const logout = useCallback(() => {
    generationRef.current += 1
    pendingRef.current = null
    commit(emptyState)
  }, [commit])

  // A 401 retry may only continue the same wallet and chat. Otherwise the
  // replayed request would carry an old session into a new login.
  const relogin = useCallback(async () => {
    const before = stateRef.current
    if (!before.token) throw new AuthRequiredError()
    const token = await runLogin()
    const after = stateRef.current
    if (after.address !== before.address || after.session !== before.session)
      throw new AuthRequiredError()
    return token
  }, [runLogin])

  useEffect(() => {
    setReloginHandler(relogin)
    return () => setReloginHandler(null)
  }, [relogin])

  useEffect(() => {
    const onChanged = (changes: Record<string, unknown>) => {
      if (StorageKeys.addresses in changes) logout()
    }
    browser.storage.local.onChanged.addListener(onChanged)
    window.addEventListener(SESSION_LOCKED, logout)
    return () => {
      browser.storage.local.onChanged.removeListener(onChanged)
      window.removeEventListener(SESSION_LOCKED, logout)
    }
  }, [logout])

  const value = useMemo<AgentContextValue>(
    () => ({
      ensureLogin,
      ensureSession,
      reloadLogin,
      session: state.session,
      history: state.history,
      setSession,
      logout,
    }),
    [
      ensureLogin,
      ensureSession,
      reloadLogin,
      state.session,
      state.history,
      setSession,
      logout,
    ]
  )

  return <AgentContext value={value}>{children}</AgentContext>
}
