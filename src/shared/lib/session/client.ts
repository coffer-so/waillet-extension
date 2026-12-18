import { browser } from 'wxt/browser'

import { StorageKeys } from '@/shared/lib/messaging/storageKeys'

import { SESSION_LOCKED } from './events'

const IDLE_MS = 60_000

// The only shared value is a revocation marker. Each document must derive
// its own non-exportable key, including every approval popup.
const epoch = async () =>
  (await browser.storage.local.get(StorageKeys.lockEpoch))[
    StorageKeys.lockEpoch
  ]

export const createPageSession = () => {
  let key: CryptoKey | null = null
  let marker: unknown
  let last = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  const wipe = () => {
    clearTimeout(timer)
    if (!key) return
    key = null
    if (typeof window !== 'undefined')
      window.dispatchEvent(new Event(SESSION_LOCKED))
  }
  const restart = () => {
    last = Date.now()
    clearTimeout(timer)
    timer = setTimeout(wipe, IDLE_MS)
  }
  const get = async () => {
    if (!key) return null
    const current = await epoch()
    const elapsed = Date.now() - last
    if (current !== marker || elapsed < 0 || elapsed >= IDLE_MS) wipe()
    return key
  }

  return {
    get,
    async set(value: CryptoKey) {
      if (value.extractable || value.algorithm.name !== 'AES-GCM')
        throw new Error('Invalid vault key')
      marker = await epoch()
      key = value
      restart()
    },
    async touch() {
      if (await get()) restart()
    },
    async clear() {
      wipe()
      await browser.storage.local.set({
        [StorageKeys.lockEpoch]: crypto.randomUUID(),
      })
    },
    wipe,
  }
}

export const session = createPageSession()
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', session.wipe)
  browser.storage.local.onChanged.addListener((changes) => {
    if (StorageKeys.lockEpoch in changes || StorageKeys.vault in changes) {
      session.wipe()
    }
  })
}
