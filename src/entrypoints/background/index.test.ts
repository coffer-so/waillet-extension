import { beforeEach, describe, expect, it, vi } from 'vitest'
import { browser } from 'wxt/browser'
import { fakeBrowser } from 'wxt/testing/fake-browser'

const { default: background } = await import('./index')

const extensionPage = () => ({
  id: browser.runtime.id,
  url: browser.runtime.getURL('/sidepanel.html'),
})

describe('background entrypoint', () => {
  beforeEach(() => {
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

  it('never sends or accepts keys through runtime messages, even from extension pages', async () => {
    background.main()
    for (const url of [
      'https://dapp.example/',
      ...['sidepanel', 'popup', 'other'].map(
        (p) => browser.runtime.getURL('/') + p + '.html'
      ),
    ]) {
      for (const data of [
        { op: 'get' },
        { op: 'set', key: [1, 2, 3] },
        { op: 'touch' },
        { op: 'clear' },
      ]) {
        expect(
          await fakeBrowser.runtime.onMessage.trigger(
            { channel: 'waillet:session', data },
            { ...extensionPage(), url },
            () => {}
          )
        ).toEqual([undefined])
      }
    }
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
})
