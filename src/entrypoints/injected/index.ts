import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script'

import { createBridge } from './lib/bridge'
import { createEip1193Provider } from './lib/eip1193Provider'
import { announceEip6963 } from './lib/eip6963'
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
  const ethereum = createEip1193Provider(bridge)
  defineIfAbsent('solana', solana)
  defineIfAbsent('ethereum', ethereum)
  defineIfAbsent('waillet', Object.freeze({ solana, ethereum }))
  announceEip6963(ethereum)
})
