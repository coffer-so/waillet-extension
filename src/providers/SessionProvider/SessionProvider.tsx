import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'

import { browser } from 'wxt/browser'

import { deriveKeys } from '@/shared/lib/keyring/derive'
import { StorageKeys } from '@/shared/lib/messaging/storageKeys'
import { session } from '@/shared/lib/session/client'
import { SESSION_LOCKED } from '@/shared/lib/session/events'
import { withKeys } from '@/shared/lib/session/withKeys'
import { lockVault } from '@/shared/lib/vault/crypto'
import { strongPassword, passwordRule } from '@/shared/lib/vault/password'
import {
  addProfile,
  listProfiles,
  parkActiveProfile,
  removeProfile,
  restoreParkedProfile,
  switchProfile,
  withVaultLock,
} from '@/shared/lib/vault/profiles'
import type { WalletProfile } from '@/shared/lib/vault/profiles'
import { clearVault, readVault } from '@/shared/lib/vault/store'
import { unlockStoredVault } from '@/shared/lib/vault/unlock'
import type { WalletAddresses } from '@/shared/types/chain'

import { SessionContext, WalletProfilesContext } from './SessionContext'
import type {
  SessionContextValue,
  SessionStatus,
  WalletProfilesValue,
} from './useSession'

type Props = { children: ReactNode }

type SessionState = {
  status: SessionStatus
  addresses: WalletAddresses | null
  profiles: WalletProfile[]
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
  const profiles = await listProfiles()
  if (!vault) return { status: 'noWallet', addresses: null, profiles }
  const addresses = await readStoredAddresses()
  const key = await session.get()
  if (!key) return { status: 'locked', addresses, profiles }
  return {
    status: 'unlocked',
    addresses: addresses ?? (await deriveAddresses().catch(() => null)),
    profiles,
  }
}

// Only the public Solana address leaves this function; secrets are zeroed.
const solanaAddressOf = (mnemonic: string) => {
  const keys = deriveKeys(mnemonic)
  keys.solana.secretKey.fill(0)
  keys.avalanche.privateKey.fill(0)
  return keys.solana.address
}

const PROFILE_KEYS: readonly string[] = [
  StorageKeys.vault,
  StorageKeys.walletProfiles,
]

export const SessionProvider = (props: Props) => {
  const { children } = props
  const [state, setState] = useState<SessionState>({
    status: 'loading',
    addresses: null,
    profiles: [],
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
      profiles: [],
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
    // Another window switched, added or removed a wallet.
    const onStorage = (changes: Record<string, unknown>) => {
      if (PROFILE_KEYS.some((key) => key in changes)) void refresh()
    }
    window.addEventListener('focus', onFocus)
    window.addEventListener(SESSION_LOCKED, onFocus)
    browser.storage.local.onChanged.addListener(onStorage)
    return () => {
      clearInterval(interval)
      browser.storage.local.onChanged.removeListener(onStorage)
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

  const unlockWithPassword = useCallback(async (password: string) => {
    // Keep the key, address cache and displayed profile bound to the same
    // vault until the unlock callback releases the cross-window lock.
    await unlockStoredVault(password, async (key) => {
      try {
        await session.set(key)
        const addresses = await deriveAddresses()
        await browser.storage.local.set({ [StorageKeys.addresses]: addresses })
        const profiles = await listProfiles()
        lastTouchRef.current = Date.now()
        setState({ status: 'unlocked', addresses, profiles })
      } catch (error) {
        await session.clear()
        throw error
      }
    })
  }, [])

  const unlock = useCallback(
    (password: string) => run(() => unlockWithPassword(password)),
    [run, unlockWithPassword]
  )

  const createWallet = useCallback(
    (mnemonic: string, password: string) =>
      run(async () => {
        if (!strongPassword(password)) throw new Error(passwordRule)
        await addProfile(
          await lockVault(mnemonic, password),
          solanaAddressOf(mnemonic)
        )
        await unlockWithPassword(password)
      }),
    [run, unlockWithPassword]
  )

  const lock = useCallback(
    () =>
      run(async () => {
        await session.clear()
        setState((previous) => ({ ...previous, status: 'locked' }))
      }),
    [run]
  )

  // Any wallet change revokes every window's session; the next wallet must be
  // unlocked with its own password.
  const settle = useCallback(async () => {
    await session.clear()
    setState(await readSessionState())
  }, [])

  const switchWallet = useCallback(
    (id: string) =>
      run(async () => {
        await switchProfile(id)
        await settle()
      }),
    [run, settle]
  )

  const addWallet = useCallback(
    () =>
      run(async () => {
        await parkActiveProfile()
        await settle()
      }),
    [run, settle]
  )

  const cancelAddWallet = useCallback(
    () =>
      run(async () => {
        await restoreParkedProfile()
        await settle()
      }),
    [run, settle]
  )

  const eraseAll = useCallback(async () => {
    await session.clear()
    await withVaultLock(async () => {
      await clearVault()
      await browser.storage.local.remove([
        StorageKeys.walletProfiles,
        StorageKeys.vaultUnlockAttempts,
        StorageKeys.grants,
        StorageKeys.addresses,
        StorageKeys.activeChain,
        StorageKeys.accountName,
      ])
    })
    setState({ status: 'noWallet', addresses: null, profiles: [] })
  }, [])

  const removeWallet = useCallback(
    (id: string) =>
      run(async () => {
        const remaining = await removeProfile(id)
        if (remaining === 0) await eraseAll()
        else await settle()
      }),
    [run, settle, eraseAll]
  )

  const resetWallet = useCallback(() => run(eraseAll), [run, eraseAll])

  const value = useMemo<SessionContextValue>(
    () => ({
      status: state.status,
      addresses: state.addresses,
      unlock,
      lock,
      createWallet,
      resetWallet,
    }),
    [state.status, state.addresses, unlock, lock, createWallet, resetWallet]
  )

  const wallets = useMemo<WalletProfilesValue>(
    () => ({
      profiles: state.profiles,
      switchWallet,
      addWallet,
      cancelAddWallet,
      removeWallet,
    }),
    [state.profiles, switchWallet, addWallet, cancelAddWallet, removeWallet]
  )

  return (
    <SessionContext value={value}>
      <WalletProfilesContext value={wallets}>{children}</WalletProfilesContext>
    </SessionContext>
  )
}
