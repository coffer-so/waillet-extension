import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script'

import { createBridge } from './lib/bridge'
import { registerWallet } from './lib/registerWallet'
import { createSolanaWallet } from './lib/solanaWallet'

const defineIfAbsent = (key: string, value: unknown) => {
  if (key in window) return
  Object.defineProperty(window, key, {
    value,
    configurable: true,
    enumerable: false,
    writable: false,
  })
}

export default defineUnlistedScript(() => {
  const bridge = createBridge()
  const solana = createSolanaWallet(bridge)
  registerWallet(solana)
  defineIfAbsent('solana', solana)
})
