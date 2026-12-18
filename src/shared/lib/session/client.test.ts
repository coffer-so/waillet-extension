import { browser } from 'wxt/browser'

import { Channel } from '@/shared/lib/messaging/protocol'

import { session } from './client'

const mockReply = (reply: unknown) =>
  vi.spyOn(browser.runtime, 'sendMessage').mockResolvedValue(reply as never)

describe('session client', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('gets the key from the background', async () => {
    const send = mockReply({ key: [1, 2, 3] })
    await expect(session.get()).resolves.toEqual([1, 2, 3])
    expect(send).toHaveBeenCalledWith({
      channel: Channel.session,
      data: { op: 'get' },
    })
  })

  it('returns null for an empty or malformed reply', async () => {
    mockReply({ key: null })
    await expect(session.get()).resolves.toBeNull()
    mockReply(undefined)
    await expect(session.get()).resolves.toBeNull()
    mockReply({ key: [999] })
    await expect(session.get()).resolves.toBeNull()
  })

  it('sends set, touch and clear on the session channel', async () => {
    const send = mockReply({ key: null })
    await session.set([7, 8])
    await session.touch()
    await session.clear()
    expect(send.mock.calls.map(([message]) => message)).toEqual([
      { channel: Channel.session, data: { op: 'set', key: [7, 8] } },
      { channel: Channel.session, data: { op: 'touch' } },
      { channel: Channel.session, data: { op: 'clear' } },
    ])
  })
})
