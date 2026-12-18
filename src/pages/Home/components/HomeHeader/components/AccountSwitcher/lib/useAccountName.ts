import { useEffect, useState } from 'react'

import { browser } from 'wxt/browser'
import type { Browser } from 'wxt/browser'

import { StorageKeys } from '@/shared/lib/messaging/storageKeys'

export const DEFAULT_ACCOUNT_NAME = 'Account 1'
export const ACCOUNT_NAME_MAX_LENGTH = 24

const readName = (value: unknown) =>
  typeof value === 'string' && value.trim().length > 0
    ? value.trim().slice(0, ACCOUNT_NAME_MAX_LENGTH)
    : DEFAULT_ACCOUNT_NAME

// A wallet has one identity across networks. Keep the existing storage key so
// reset removes all labels. Serialize migration and edits across extension views.
type Names = Record<string, unknown>
const key = StorageKeys.accountName
const asNames = (value: unknown): Names =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Names)
    : {}

const namesFor = (account: string, value?: string) => {
  const update = async () => {
    const stored: unknown = (await browser.storage.local.get(key))[key]
    const legacy = typeof stored === 'string'
    const names = legacy
      ? { [account]: readName(stored) }
      : { ...asNames(stored) }
    if (value !== undefined) {
      const next = readName(value)
      if (next === DEFAULT_ACCOUNT_NAME) delete names[account]
      else names[account] = next
    }
    if (legacy || value !== undefined) {
      if (Object.keys(names).length)
        await browser.storage.local.set({ [key]: names })
      else await browser.storage.local.remove(key)
    }
    return names
  }
  return navigator.locks
    ? navigator.locks.request('waillet-account-names', update)
    : update()
}

export const saveAccountName = (account: string, name: string) =>
  namesFor(account, name)

export const useAccountName = (account: string) => {
  const [names, setNames] = useState<Names>({})
  useEffect(() => {
    let current = true
    const onChanged = (
      changes: Record<string, Browser.storage.StorageChange>
    ) => {
      const change = changes[key]
      if (!change) return
      current = false
      setNames(asNames(change.newValue))
    }
    browser.storage.local.onChanged.addListener(onChanged)
    void namesFor(account)
      .then((result) => {
        if (current) setNames(result)
      })
      .catch(() => undefined)
    return () => {
      current = false
      browser.storage.local.onChanged.removeListener(onChanged)
    }
  }, [account])
  return readName(names[account])
}
