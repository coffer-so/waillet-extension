import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'

import { browser } from 'wxt/browser'

import { StorageKeys } from '@/shared/lib/messaging/storageKeys'
import { session } from '@/shared/lib/session/client'
import { SESSION_LOCKED } from '@/shared/lib/session/events'
import { withKeys } from '@/shared/lib/session/withKeys'
import { lockVault } from '@/shared/lib/vault/crypto'
import { strongPassword, passwordRule } from '@/shared/lib/vault/password'
import { clearVault, readVault, writeVault } from '@/shared/lib/vault/store'
import { unlockStoredVault } from '@/shared/lib/vault/unlock'
import type { WalletAddresses } from '@/shared/types/chain'

import { SessionContext } from './SessionContext'
import type { SessionContextValue, SessionStatus } from './useSession'

type Props = { children: ReactNode }

type SessionState = {
  status: SessionStatus
  addresses: WalletAddresses | null
}

const REFRESH_INTERVAL_MS = 5_000
const TOUCH_THROTTLE_MS = 5_000
const ACTIVITY_EVENTS = ['pointerdown', 'keydown'] as const

const isWalletAddresses = (value: unknown): value is WalletAddresses => {
  if (typeof value !== 'object' || value === null) return false
  const { solana, avalanche } = value as Record<string, unknown>
  return (
    typeof solana === 'string' &&
    typeof avalanche === 'string' &&
    avalanche.startsWith('0x')
  )
}

const readStoredAddresses = async () => {
  const stored = await browser.storage.local.get(StorageKeys.addresses)
  const value: unknown = stored[StorageKeys.addresses]
  return isWalletAddresses(value) ? value : null
}

const deriveAddresses = () =>
  withKeys(async (keys): Promise<WalletAddresses> => ({
    solana: keys.solana.address,
    avalanche: keys.avalanche.address,
  }))

const readSessionState = async (): Promise<SessionState> => {
  const vault = await readVault()
  if (!vault) return { status: 'noWallet', addresses: null }
  const addresses = await readStoredAddresses()
  const key = await session.get()
  if (!key) return { status: 'locked', addresses }
  return {
    status: 'unlocked',
    addresses: addresses ?? (await deriveAddresses().catch(() => null)),
  }
}

const unlockWithPassword = async (password: string) => {
  const key = await unlockStoredVault(password)
  await session.set(key)
  try {
    const addresses = await deriveAddresses()
    await browser.storage.local.set({ [StorageKeys.addresses]: addresses })
    return addresses
  } catch (error) {
    await session.clear()
    throw error
  }
}

export const SessionProvider = (props: Props) => {
  const { children } = props
  const [state, setState] = useState<SessionState>({
    status: 'loading',
    addresses: null,
  })
  const busyRef = useRef(0)
  const generationRef = useRef(0)
  const lastTouchRef = useRef(0)

  const refresh = useCallback(async () => {
    if (busyRef.current > 0) return
    const generation = generationRef.current
    const next = await readSessionState().catch((): SessionState => ({
      status: 'locked',
      addresses: null,
    }))
    if (busyRef.current > 0 || generation !== generationRef.current) return
    setState(next)
  }, [])

  const run = useCallback(async <T,>(operation: () => Promise<T>) => {
    busyRef.current += 1
    generationRef.current += 1
    try {
      return await operation()
    } finally {
      busyRef.current -= 1
    }
  }, [])

  useEffect(() => {
    void refresh()
    const interval = setInterval(() => void refresh(), REFRESH_INTERVAL_MS)
    const onFocus = () => void refresh()
    window.addEventListener('focus', onFocus)
    window.addEventListener(SESSION_LOCKED, onFocus)
    return () => {
      clearInterval(interval)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener(SESSION_LOCKED, onFocus)
    }
  }, [refresh])

  const unlocked = state.status === 'unlocked'

  useEffect(() => {
    if (!unlocked) return
    const onActivity = () => {
      const now = Date.now()
      if (now - lastTouchRef.current < TOUCH_THROTTLE_MS) return
      lastTouchRef.current = now
      session.touch().catch(() => undefined)
    }
    for (const type of ACTIVITY_EVENTS) {
      window.addEventListener(type, onActivity, true)
    }
    return () => {
      for (const type of ACTIVITY_EVENTS) {
        window.removeEventListener(type, onActivity, true)
      }
    }
  }, [unlocked])

  const unlock = useCallback(
    (password: string) =>
      run(async () => {
        const addresses = await unlockWithPassword(password)
        lastTouchRef.current = Date.now()
        setState({ status: 'unlocked', addresses })
      }),
    [run]
  )

  const createWallet = useCallback(
    (mnemonic: string, password: string) =>
      run(async () => {
        if (!strongPassword(password)) throw new Error(passwordRule)
        await writeVault(await lockVault(mnemonic, password))
        const addresses = await unlockWithPassword(password)
        lastTouchRef.current = Date.now()
        setState({ status: 'unlocked', addresses })
      }),
    [run]
  )

  const lock = useCallback(
    () =>
      run(async () => {
        await session.clear()
        setState((previous) => ({ ...previous, status: 'locked' }))
      }),
    [run]
  )

  const resetWallet = useCallback(
    () =>
      run(async () => {
        await session.clear()
        await clearVault()
        await browser.storage.local.remove([
          StorageKeys.vaultUnlockAttempts,
          StorageKeys.grants,
          StorageKeys.addresses,
          StorageKeys.activeChain,
          StorageKeys.accountName,
        ])
        setState({ status: 'noWallet', addresses: null })
      }),
    [run]
  )

  const value = useMemo<SessionContextValue>(
    () => ({
      status: state.status,
      addresses: state.addresses,
      unlock,
      lock,
      createWallet,
      resetWallet,
    }),
    [state, unlock, lock, createWallet, resetWallet]
  )

  return <SessionContext value={value}>{children}</SessionContext>
}
