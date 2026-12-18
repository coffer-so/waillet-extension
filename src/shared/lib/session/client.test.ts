import { browser } from 'wxt/browser'

import { createPageSession } from './client'

const key = (extractable = false) =>
  crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, extractable, [
    'decrypt',
  ])

describe('document session', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })
  it('does not expose keys to another page, messages or storage', async () => {
    const send = vi.spyOn(browser.runtime, 'sendMessage')
    const panel = createPageSession()
    const popup = createPageSession()
    const secret = await key()
    await panel.set(secret)
    expect(await popup.get()).toBeNull()
    expect(await panel.get()).toBe(secret)
    expect(send).not.toHaveBeenCalled()
    expect(await browser.storage.local.get(null)).toEqual({})
    await popup.set(await key())
    await panel.clear()
    expect(await popup.get()).toBeNull()
    expect(await panel.get()).toBeNull()
  })
  it('rejects extractable keys', async () => {
    await expect(createPageSession().set(await key(true))).rejects.toThrow()
  })
  it('expires on inactivity or backwards clock, never on a read alone', async () => {
    vi.useFakeTimers()
    const session = createPageSession()
    const secret = await key()
    await session.set(secret)
    vi.advanceTimersByTime(50_000)
    await session.touch()
    vi.advanceTimersByTime(59_999)
    expect(await session.get()).toBe(secret)
    vi.advanceTimersByTime(1)
    await session.touch()
    expect(await session.get()).toBeNull()
    await session.set(secret)
    vi.setSystemTime(Date.now() - 100)
    expect(await session.get()).toBeNull()
  })
})
