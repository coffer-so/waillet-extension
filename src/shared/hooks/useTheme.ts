import { useCallback, useEffect, useState } from 'react'

import { browser } from 'wxt/browser'

import { StorageKeys } from '@/shared/lib/messaging/storageKeys'

export type Theme = 'light' | 'dark'

const LOCAL_MIRROR_KEY = 'waillet-theme'

const isTheme = (value: unknown): value is Theme =>
  value === 'light' || value === 'dark'

const readMirror = (): Theme | null => {
  try {
    const value = localStorage.getItem(LOCAL_MIRROR_KEY)
    return isTheme(value) ? value : null
  } catch {
    return null
  }
}

const writeMirror = (theme: Theme) => {
  try {
    localStorage.setItem(LOCAL_MIRROR_KEY, theme)
  } catch {
    return
  }
}

const systemTheme = (): Theme =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light'

const applyTheme = (theme: Theme) => {
  document.documentElement.dataset.theme = theme
}

export const useTheme = () => {
  const [theme, setThemeState] = useState<Theme>(
    () => readMirror() ?? systemTheme()
  )

  useEffect(() => {
    applyTheme(theme)
  }, [theme])

  useEffect(() => {
    let active = true
    browser.storage.local
      .get(StorageKeys.theme)
      .then((stored) => {
        const value = stored[StorageKeys.theme]
        if (!active) return
        if (isTheme(value)) {
          writeMirror(value)
          setThemeState(value)
        }
      })
      .catch(() => undefined)

    const onChanged = (
      changes: Record<string, { newValue?: unknown }>,
      area: string
    ) => {
      const value = changes[StorageKeys.theme]?.newValue
      if (area === 'local' && isTheme(value)) setThemeState(value)
    }
    browser.storage.onChanged.addListener(onChanged)

    return () => {
      active = false
      browser.storage.onChanged.removeListener(onChanged)
    }
  }, [])

  const setTheme = useCallback((next: Theme) => {
    applyTheme(next)
    writeMirror(next)
    setThemeState(next)
    void browser.storage.local.set({ [StorageKeys.theme]: next })
  }, [])

  return { theme, setTheme }
}
