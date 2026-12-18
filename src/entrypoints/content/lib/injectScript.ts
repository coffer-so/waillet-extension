import { browser } from 'wxt/browser'

export const injectScript = () => {
  const script = document.createElement('script')
  script.src = browser.runtime.getURL('/injected.js')
  const remove = () => script.remove()
  script.addEventListener('load', remove)
  script.addEventListener('error', remove)
  ;(document.head ?? document.documentElement).appendChild(script)
}
