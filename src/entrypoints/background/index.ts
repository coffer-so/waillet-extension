import { browser } from 'wxt/browser'
import type { Browser } from 'wxt/browser'
import { defineBackground } from 'wxt/utils/define-background'

import {
  Channel,
  parseEnvelope,
  parseSessionMessage,
} from '@/shared/lib/messaging/protocol'

import { isExtensionSender } from './lib/isExtensionSender'
import { createRouter } from './lib/router'
import { stripRpcOrigin } from './lib/rpcOrigin'
import { createSessionStash } from './lib/sessionStash'

const LOCK_ALARM = 'cwallet-lock'

export default defineBackground(() => {
  void browser.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })
  void browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })
  void stripRpcOrigin().catch(() => undefined)

  const stash = createSessionStash(Date.now)
  const router = createRouter()

  const handleSession = (
    data: unknown,
    sender: Browser.runtime.MessageSender
  ) => {
    if (!isExtensionSender(sender)) return undefined
    const message = parseSessionMessage(data)
    if (!message) return undefined
    return Promise.resolve().then(() => stash.handle(message))
  }

  browser.runtime.onMessage.addListener((message: unknown, sender) => {
    const envelope = parseEnvelope(message)
    if (envelope?.channel === Channel.dapp) {
      return router.handleDapp(envelope.data, sender)
    }
    if (envelope?.channel === Channel.approval) {
      return router.handleApproval(envelope.data, sender)
    }
    if (envelope?.channel === Channel.session) {
      return handleSession(envelope.data, sender)
    }
    return undefined
  })

  void browser.alarms.create(LOCK_ALARM, { periodInMinutes: 0.5 })
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === LOCK_ALARM) stash.sweep()
  })
})
