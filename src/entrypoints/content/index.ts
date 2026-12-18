import { defineContentScript } from 'wxt/utils/define-content-script'

import { injectScript } from './lib/injectScript'
import { relay } from './lib/relay'

export default defineContentScript({
  matches: ['https://*/*', 'http://localhost/*', 'http://127.0.0.1/*'],
  runAt: 'document_start',
  main: () => {
    relay()
    injectScript()
  },
})
