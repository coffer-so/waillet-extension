import { browser } from 'wxt/browser'

import { sendToBackground } from '@/shared/lib/messaging/channels'
import {
  Channel,
  parseDappRequest,
  parseDappResponse,
  parseEnvelope,
  RpcError,
} from '@/shared/lib/messaging/protocol'
import type { DappRequest, DappResponse } from '@/shared/lib/messaging/protocol'
import { toDappError } from '@/shared/lib/messaging/rpcErrors'

const toPage = (payload: unknown) => {
  window.dispatchEvent(
    new CustomEvent(Channel.content, { detail: JSON.stringify(payload) })
  )
}

const readRequest = (event: Event) => {
  const { detail } = event as CustomEvent<unknown>
  if (typeof detail !== 'string') return null
  try {
    return parseDappRequest(JSON.parse(detail))
  } catch {
    return null
  }
}

const askBackground = async (request: DappRequest): Promise<DappResponse> => {
  try {
    const reply = parseDappResponse(
      await sendToBackground<unknown>(Channel.dapp, request)
    )
    return reply && reply.id === request.id
      ? reply
      : toDappError(request.id, RpcError.expired)
  } catch {
    return toDappError(request.id, RpcError.expired)
  }
}

export const relay = () => {
  const onPage = (event: Event) => {
    const request = readRequest(event)
    if (!request) return
    void askBackground(request).then(toPage)
  }

  const onBackground = (message: unknown) => {
    const envelope = parseEnvelope(message)
    if (envelope?.channel !== Channel.content) return
    if (typeof envelope.data !== 'object' || envelope.data === null) return
    toPage(envelope.data)
  }

  window.addEventListener(Channel.page, onPage)
  browser.runtime.onMessage.addListener(onBackground)

  return () => {
    window.removeEventListener(Channel.page, onPage)
    browser.runtime.onMessage.removeListener(onBackground)
  }
}
