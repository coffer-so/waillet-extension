import { afterEach, describe, expect, it, vi } from 'vitest'

import { Channel, RpcError } from '@/shared/lib/messaging/protocol'

import { createBridge } from './bridge'

const replyFromContent = (detail: unknown) => {
  window.dispatchEvent(
    new CustomEvent(Channel.content, { detail: JSON.stringify(detail) })
  )
}

const captureRequests = () => {
  const requests: unknown[] = []
  const listener = (event: Event) => {
    requests.push(JSON.parse((event as CustomEvent<string>).detail))
  }
  window.addEventListener(Channel.page, listener)
  return {
    requests,
    stop: () => window.removeEventListener(Channel.page, listener),
  }
}

describe('bridge', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('dispatches a page event and resolves with the matching reply', async () => {
    const capture = captureRequests()
    const bridge = createBridge()
    const pending = bridge.request('solana', 'connect', {})
    const [request] = capture.requests as { id: string }[]
    expect(request).toMatchObject({
      chain: 'solana',
      method: 'connect',
      params: {},
    })
    replyFromContent({ id: 'other', result: 'ignored' })
    replyFromContent({ id: request?.id, result: { accounts: ['abc'] } })
    await expect(pending).resolves.toEqual({ accounts: ['abc'] })
    capture.stop()
  })

  it('rejects with the code of an error reply', async () => {
    const capture = captureRequests()
    const bridge = createBridge()
    const pending = bridge.request('avalanche', 'personal_sign', [])
    const [request] = capture.requests as { id: string }[]
    replyFromContent({ id: request?.id, error: RpcError.userRejected })
    await expect(pending).rejects.toMatchObject({ code: 4001 })
    capture.stop()
  })

  it('times out with the expired error', async () => {
    vi.useFakeTimers()
    const bridge = createBridge()
    const pending = bridge.request('solana', 'signMessage', { message: '' })
    const assertion = expect(pending).rejects.toMatchObject({
      code: RpcError.expired.code,
    })
    vi.advanceTimersByTime(5 * 60 * 1000)
    await assertion
  })

  it('passes dApp events to listeners and ignores malformed details', () => {
    const bridge = createBridge()
    const listener = vi.fn()
    const stop = bridge.onEvent(listener)
    window.dispatchEvent(new CustomEvent(Channel.content, { detail: '{' }))
    replyFromContent({ event: 'accountsChanged', chain: 'avalanche', data: [] })
    expect(listener).toHaveBeenCalledExactlyOnceWith({
      event: 'accountsChanged',
      chain: 'avalanche',
      data: [],
    })
    stop()
    replyFromContent({ event: 'disconnect', chain: 'solana', data: null })
    expect(listener).toHaveBeenCalledTimes(1)
  })
})
