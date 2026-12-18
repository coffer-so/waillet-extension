import { useCallback, useEffect, useState } from 'react'

import { browser } from 'wxt/browser'

import { parseGrant } from '@/shared/lib/messaging/protocol'
import type { Grant } from '@/shared/lib/messaging/protocol'
import { StorageKeys } from '@/shared/lib/messaging/storageKeys'

const toGrants = (value: unknown): Grant[] =>
  Array.isArray(value)
    ? value
        .map((item) => parseGrant(item))
        .filter((grant): grant is Grant => grant !== null)
    : []

const readGrants = async () =>
  toGrants(
    (await browser.storage.local.get(StorageKeys.grants))[StorageKeys.grants]
  )

const sameGrant = (left: Grant, right: Grant) =>
  left.chain === right.chain && left.origin === right.origin

export const useGrants = () => {
  const [data, setData] = useState<Grant[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)

  useEffect(() => {
    let active = true
    let changed = false
    readGrants()
      .then((grants) => {
        if (active && !changed) setData(grants)
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason : new Error())
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    const onChanged = (changes: Record<string, { newValue?: unknown }>) => {
      if (StorageKeys.grants in changes) {
        changed = true
        setData(toGrants(changes[StorageKeys.grants]?.newValue))
      }
    }
    browser.storage.local.onChanged.addListener(onChanged)

    return () => {
      active = false
      browser.storage.local.onChanged.removeListener(onChanged)
    }
  }, [])

  const revoke = useCallback(async (grant: Grant) => {
    const next = (await readGrants()).filter((item) => !sameGrant(item, grant))
    await browser.storage.local.set({ [StorageKeys.grants]: next })
    setData(next)
  }, [])

  return { data, loading, error, revoke }
}
