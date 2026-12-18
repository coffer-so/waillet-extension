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

export const saveAccountName = async (name: string) => {
  const next = name.trim().slice(0, ACCOUNT_NAME_MAX_LENGTH)
  if (next.length === 0 || next === DEFAULT_ACCOUNT_NAME) {
    await browser.storage.local.remove(StorageKeys.accountName)
    return
  }
  await browser.storage.local.set({ [StorageKeys.accountName]: next })
}

export const useAccountName = () => {
  const [name, setName] = useState(DEFAULT_ACCOUNT_NAME)

  useEffect(() => {
    let active = true
    void browser.storage.local.get(StorageKeys.accountName).then((stored) => {
      if (active) setName(readName(stored[StorageKeys.accountName]))
    })
    const onChanged = (
      changes: Record<string, Browser.storage.StorageChange>
    ) => {
      const change = changes[StorageKeys.accountName]
      if (change) setName(readName(change.newValue))
    }
    browser.storage.local.onChanged.addListener(onChanged)
    return () => {
      active = false
      browser.storage.local.onChanged.removeListener(onChanged)
    }
  }, [])

  return name
}
