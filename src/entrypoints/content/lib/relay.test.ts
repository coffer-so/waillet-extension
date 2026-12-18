import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { browser } from 'wxt/browser'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { Channel, RpcError } from '@/shared/lib/messaging/protocol'

import { relay } from './relay'

const validRequest = {
  id: 'req-1',
  chain: 'avalanche',
  method: 'eth_requestAccounts',
  params: [],
}

const fromPage = (detail: unknown) => {
  window.dispatchEvent(new CustomEvent(Channel.page, { detail }))
}

const captureReplies = () => {
  const replies: unknown[] = []
  const listener = (event: Event) => {
    replies.push(JSON.parse((event as CustomEvent<string>).detail))
  }
  window.addEventListener(Channel.content, listener)
  return {
    replies,
    stop: () => window.removeEventListener(Channel.content, listener),
  }
}

describe('content relay', () => {
  let stop: () => void = () => {}
  let capture: ReturnType<typeof captureReplies>

  beforeEach(() => {
    stop = relay()
    capture = captureReplies()
  })

  afterEach(() => {
    stop()
    capture.stop()
    vi.restoreAllMocks()
  })

  it('forwards a valid request and dispatches the reply to the page', async () => {
    const sendMessage = vi
      .spyOn(fakeBrowser.runtime, 'sendMessage')
      .mockResolvedValue({ id: 'req-1', result: ['0xabc'] } as never)

    fromPage(JSON.stringify(validRequest))

    await vi.waitFor(() => expect(capture.replies).toHaveLength(1))
    expect(sendMessage).toHaveBeenCalledWith({
      channel: Channel.dapp,
      data: validRequest,
    })
    expect(capture.replies[0]).toEqual({ id: 'req-1', result: ['0xabc'] })
  })

  it.each([
    ['an object detail', validRequest],
    ['malformed JSON', '{'],
    [
      'an unknown method',
      JSON.stringify({ ...validRequest, method: 'eth_sign' }),
    ],
    ['a missing id', JSON.stringify({ ...validRequest, id: '' })],
  ])('drops %s', async (_label, detail) => {
    const sendMessage = vi.spyOn(fakeBrowser.runtime, 'sendMessage')
    fromPage(detail)
    await Promise.resolve()
    expect(sendMessage).not.toHaveBeenCalled()
    expect(capture.replies).toEqual([])
  })

  it('answers expired when the background is gone', async () => {
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockRejectedValue(
      new Error('Could not establish connection')
    )
    fromPage(JSON.stringify(validRequest))
    await vi.waitFor(() => expect(capture.replies).toHaveLength(1))
    expect(capture.replies[0]).toEqual({
      id: 'req-1',
      error: RpcError.expired,
    })
  })

  it('answers expired when the reply does not match the request', async () => {
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValue(undefined)
    fromPage(JSON.stringify(validRequest))
    await vi.waitFor(() => expect(capture.replies).toHaveLength(1))
    expect(capture.replies[0]).toEqual({
      id: 'req-1',
      error: RpcError.expired,
    })
  })

  it('forwards background events to the page', async () => {
    const event = { event: 'accountsChanged', chain: 'avalanche', data: [] }
    await fakeBrowser.runtime.onMessage.trigger(
      { channel: Channel.content, data: event },
      { id: browser.runtime.id },
      () => {}
    )
    await fakeBrowser.runtime.onMessage.trigger(
      { channel: Channel.dapp, data: event },
      { id: browser.runtime.id },
      () => {}
    )
    expect(capture.replies).toEqual([event])
  })
})
