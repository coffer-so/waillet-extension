import { browser } from 'wxt/browser'
import { defineBackground } from 'wxt/utils/define-background'

import { Channel, parseEnvelope } from '@/shared/lib/messaging/protocol'

import { createRouter } from './lib/router'
import { stripRpcOrigin } from './lib/rpcOrigin'

export default defineBackground(() => {
  void browser.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })
  // Some Chromium derivatives expose extensions without a side panel.
  if (browser.sidePanel?.setPanelBehavior) {
    void browser.sidePanel
      .setPanelBehavior({ openPanelOnActionClick: true })
      .catch(() => browser.action.setPopup({ popup: 'sidepanel.html' }))
  } else {
    void browser.action.setPopup({ popup: 'sidepanel.html' })
  }
  void stripRpcOrigin().catch(() => undefined)

  const router = createRouter()

  browser.runtime.onMessage.addListener((message: unknown, sender) => {
    const envelope = parseEnvelope(message)
    if (envelope?.channel === Channel.dapp) {
      return router.handleDapp(envelope.data, sender)
    }
    if (envelope?.channel === Channel.approval) {
      return router.handleApproval(envelope.data, sender)
    }
    return undefined
  })
})
