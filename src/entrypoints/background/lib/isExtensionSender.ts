import { browser } from 'wxt/browser'
import type { Browser } from 'wxt/browser'

export const isExtensionSender = (sender: Browser.runtime.MessageSender) =>
  sender.id === browser.runtime.id &&
  typeof sender.url === 'string' &&
  sender.url.startsWith(browser.runtime.getURL('/'))
