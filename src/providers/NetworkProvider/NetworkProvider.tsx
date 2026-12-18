import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'

import { browser } from 'wxt/browser'

import { StorageKeys } from '@/shared/lib/messaging/storageKeys'
import type { ChainId } from '@/shared/types/chain'

import { NetworkContext } from './NetworkContext'
import type { ChainChangeListener, NetworkContextValue } from './useNetwork'

type Props = { children: ReactNode }

const DEFAULT_CHAIN: ChainId = 'solana'

const isChainId = (value: unknown): value is ChainId =>
  value === 'solana' || value === 'avalanche'

export const NetworkProvider = (props: Props) => {
  const { children } = props
  const [activeChain, setActiveChainState] = useState<ChainId>(DEFAULT_CHAIN)
  const chainRef = useRef<ChainId>(DEFAULT_CHAIN)
  const changedRef = useRef(false)
  const listenersRef = useRef(new Set<ChainChangeListener>())

  const apply = useCallback((chain: ChainId) => {
    changedRef.current = true
    if (chain === chainRef.current) return
    chainRef.current = chain
    setActiveChainState(chain)
    for (const listener of [...listenersRef.current]) listener(chain)
  }, [])

  useEffect(() => {
    let active = true
    browser.storage.local
      .get(StorageKeys.activeChain)
      .then((stored) => {
        const value: unknown = stored[StorageKeys.activeChain]
        if (!active || changedRef.current || !isChainId(value)) return
        chainRef.current = value
        setActiveChainState(value)
      })
      .catch(() => undefined)

    const onChanged = (changes: Record<string, { newValue?: unknown }>) => {
      const value = changes[StorageKeys.activeChain]?.newValue
      if (isChainId(value)) apply(value)
    }
    browser.storage.local.onChanged.addListener(onChanged)

    return () => {
      active = false
      browser.storage.local.onChanged.removeListener(onChanged)
    }
  }, [apply])

  const setActiveChain = useCallback(
    async (chain: ChainId) => {
      apply(chain)
      await browser.storage.local.set({ [StorageKeys.activeChain]: chain })
    },
    [apply]
  )

  const onChainChange = useCallback((listener: ChainChangeListener) => {
    listenersRef.current.add(listener)
    return () => {
      listenersRef.current.delete(listener)
    }
  }, [])

  const value = useMemo<NetworkContextValue>(
    () => ({ activeChain, setActiveChain, onChainChange }),
    [activeChain, setActiveChain, onChainChange]
  )

  return <NetworkContext value={value}>{children}</NetworkContext>
}
