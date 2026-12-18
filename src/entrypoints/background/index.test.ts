import { beforeEach, describe, expect, it, vi } from 'vitest'
import { browser } from 'wxt/browser'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { Channel } from '@/shared/lib/messaging/protocol'

const stash = vi.hoisted(() => ({
  handle: vi.fn(() => ({ key: null })),
  sweep: vi.fn(),
}))

vi.mock('./lib/sessionStash', () => ({
  createSessionStash: () => stash,
}))

const { default: background } = await import('./index')

const extensionPage = () => ({
  id: browser.runtime.id,
  url: browser.runtime.getURL('/sidepanel.html'),
})

describe('background entrypoint', () => {
  beforeEach(() => {
    stash.handle.mockClear()
    stash.sweep.mockClear()
    vi.spyOn(fakeBrowser.storage.local, 'setAccessLevel').mockResolvedValue()
    vi.spyOn(fakeBrowser.sidePanel, 'setPanelBehavior').mockResolvedValue()
    vi.spyOn(
      fakeBrowser.declarativeNetRequest,
      'updateSessionRules'
    ).mockResolvedValue()
  })

  it('locks storage to trusted contexts and opens the side panel on click', () => {
    background.main()
    expect(fakeBrowser.storage.local.setAccessLevel).toHaveBeenCalledWith({
      accessLevel: 'TRUSTED_CONTEXTS',
    })
    expect(fakeBrowser.sidePanel.setPanelBehavior).toHaveBeenCalledWith({
      openPanelOnActionClick: true,
    })
    expect(
      fakeBrowser.declarativeNetRequest.updateSessionRules
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        addRules: [
          expect.objectContaining({
            condition: expect.objectContaining({
              requestDomains: ['api.mainnet-beta.solana.com'],
              initiatorDomains: [fakeBrowser.runtime.id],
            }),
          }),
        ],
      })
    )
  })

  it('answers session messages from extension pages only', async () => {
    background.main()
    const message = { channel: Channel.session, data: { op: 'get' } }

    const [fromPage] = await fakeBrowser.runtime.onMessage.trigger(
      message,
      { id: browser.runtime.id, url: 'https://dapp.example/' },
      () => {}
    )
    expect(fromPage).toBeUndefined()
    expect(stash.handle).not.toHaveBeenCalled()

    const [fromPanel] = await fakeBrowser.runtime.onMessage.trigger(
      message,
      extensionPage(),
      () => {}
    )
    expect(fromPanel).toEqual({ key: null })
    expect(stash.handle).toHaveBeenCalledWith({ op: 'get' })
  })

  it('ignores messages without a known envelope', async () => {
    background.main()
    const results = await fakeBrowser.runtime.onMessage.trigger(
      { channel: 'other', data: {} },
      extensionPage(),
      () => {}
    )
    expect(results).toEqual([undefined])
  })

  it('sweeps the session stash on the lock alarm', async () => {
    background.main()
    expect(await browser.alarms.get('waillet-lock')).toMatchObject({
      periodInMinutes: 0.5,
    })
    await fakeBrowser.alarms.onAlarm.trigger({
      name: 'waillet-lock',
      scheduledTime: Date.now(),
      periodInMinutes: 0.5,
      persistAcrossSessions: false,
    })
    expect(stash.sweep).toHaveBeenCalledTimes(1)
  })
})
