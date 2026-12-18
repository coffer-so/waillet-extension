import type {
  Wallet,
  WindowAppReadyEvent,
  WindowAppReadyEventAPI,
} from '@wallet-standard/base'

export const registerWallet = (wallet: Wallet) => {
  const register = (api: WindowAppReadyEventAPI) => {
    api.register(wallet)
  }
  window.addEventListener('wallet-standard:app-ready', (event) => {
    register((event as WindowAppReadyEvent).detail)
  })
  window.dispatchEvent(
    new CustomEvent('wallet-standard:register-wallet', {
      detail: register,
      bubbles: false,
      cancelable: false,
      composed: false,
    })
  )
}
