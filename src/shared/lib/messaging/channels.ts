import { browser } from 'wxt/browser'

import type { ChannelEnvelope, ChannelName } from './protocol'

export const createEnvelope = <T>(
  channel: ChannelName,
  data: T
): ChannelEnvelope<T> => ({ channel, data })

export const sendToBackground = async <R>(
  channel: ChannelName,
  data: unknown
): Promise<R> =>
  (await browser.runtime.sendMessage(createEnvelope(channel, data))) as R
