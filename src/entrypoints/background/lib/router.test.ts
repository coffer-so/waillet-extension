import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { browser } from 'wxt/browser'
import type { Browser } from 'wxt/browser'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { Channel, RpcError } from '@/shared/lib/messaging/protocol'
import type { Grant } from '@/shared/lib/messaging/protocol'
import { StorageKeys } from '@/shared/lib/messaging/storageKeys'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { createRouter } from './router'

type Sender = Browser.runtime.MessageSender

const ORIGIN = 'https://dapp.example'
const OTHER_SOLANA = '11111111111111111111111111111111'

const pageSender = (origin = ORIGIN, tabId = 7): Sender => ({
  id: browser.runtime.id,
  origin,
  url: `${origin}/swap`,
  tab: { id: tabId } as Browser.tabs.Tab,
})

const popupSender = (): Sender => ({
  id: browser.runtime.id,
  url: browser.runtime.getURL('/popup.html#/approve/x'),
})

const request = (method: string, params: unknown = {}, chain = 'solana') => ({
  id: `page-${method}`,
  chain,
  method,
  params,
})

const seedWallet = async () => {
  await browser.storage.local.set({
    [StorageKeys.addresses]: TEST_ADDRESSES,
    [StorageKeys.activeChain]: 'solana',
  })
}

const seedGrant = async (grant: Partial<Grant> = {}) => {
  await browser.storage.local.set({
    [StorageKeys.grants]: [
      {
        chain: 'solana',
        origin: ORIGIN,
        address: TEST_ADDRESSES.solana,
        grantedAt: 1,
        ...grant,
      },
    ],
  })
}

const storedGrants = async () =>
  (await browser.storage.local.get(StorageKeys.grants))[StorageKeys.grants]

describe('background router', () => {
  let clock = 1_000
  let counter = 0
  const now = () => clock
  const createId = () => `id-${++counter}`
  let createWindow: ReturnType<typeof vi.spyOn>

  beforeEach(async () => {
    clock = 1_000
    counter = 0
    createWindow = vi.spyOn(fakeBrowser.windows, 'create')
    await seedWallet()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const lastWindowId = async () =>
    ((await createWindow.mock.results.at(-1)?.value) as { id: number }).id

  it.each([
    { origin: 'null' },
    { origin: 'chrome-extension://abc' },
    { origin: undefined, url: 'file:///tmp/page.html' },
    { origin: undefined, url: undefined },
  ])('ignores the origin %o', ({ origin, url }) => {
    const router = createRouter({ now, createId })
    const sender: Sender = {
      id: browser.runtime.id,
      origin,
      url,
      tab: { id: 1 } as Browser.tabs.Tab,
    }
    expect(router.handleDapp(request('connect'), sender)).toBeUndefined()
  })

  it('opens one approval popup for connect from an unknown origin', async () => {
    const router = createRouter({ now, createId })
    void router.handleDapp(request('connect'), pageSender())

    await vi.waitFor(() => expect(createWindow).toHaveBeenCalledTimes(1))
    expect(createWindow).toHaveBeenCalledWith(
      expect.objectContaining({
        url: browser.runtime.getURL('/popup.html#/approve/id-1'),
        type: 'popup',
        width: 380,
        height: 640,
      })
    )
    await expect(
      router.handleApproval({ op: 'get', id: 'id-1' }, popupSender())
    ).resolves.toEqual({
      request: {
        id: 'id-1',
        chain: 'solana',
        method: 'connect',
        params: {},
        origin: ORIGIN,
        tabId: 7,
        address: TEST_ADDRESSES.solana,
        createdAt: 1_000,
      },
    })
  })

  it('grants the origin and answers the page when connect is approved', async () => {
    const router = createRouter({ now, createId })
    const reply = router.handleDapp(request('connect'), pageSender())
    await vi.waitFor(() => expect(createWindow).toHaveBeenCalled())

    await expect(
      router.handleApproval(
        {
          op: 'answer',
          id: 'id-1',
          result: { accounts: [TEST_ADDRESSES.solana] },
        },
        popupSender()
      )
    ).resolves.toEqual({ ok: true })

    await expect(reply).resolves.toEqual({
      id: 'page-connect',
      result: { accounts: [TEST_ADDRESSES.solana] },
    })
    expect(await storedGrants()).toEqual([
      {
        chain: 'solana',
        origin: ORIGIN,
        address: TEST_ADDRESSES.solana,
        grantedAt: 1_000,
      },
    ])
    expect(await fakeBrowser.windows.get(await lastWindowId())).toBeUndefined()
  })

  it('answers eth_requestAccounts with the address list', async () => {
    const router = createRouter({ now, createId })
    const reply = router.handleDapp(
      request('eth_requestAccounts', [], 'avalanche'),
      pageSender()
    )
    await vi.waitFor(() => expect(createWindow).toHaveBeenCalled())
    await router.handleApproval(
      {
        op: 'answer',
        id: 'id-1',
        result: { accounts: [TEST_ADDRESSES.avalanche] },
      },
      popupSender()
    )
    await expect(reply).resolves.toEqual({
      id: 'page-eth_requestAccounts',
      result: [TEST_ADDRESSES.avalanche],
    })
  })

  it('rejects a second request from the same origin while one is open', async () => {
    const router = createRouter({ now, createId })
    void router.handleDapp(request('connect'), pageSender())
    await vi.waitFor(() => expect(createWindow).toHaveBeenCalled())

    await expect(
      router.handleDapp(request('connect'), pageSender(ORIGIN, 8))
    ).resolves.toEqual({
      id: 'page-connect',
      error: RpcError.userRejected,
    })
    expect(createWindow).toHaveBeenCalledTimes(1)
  })

  it('answers 4001 when the popup is closed and cools the origin down for 30 s', async () => {
    const router = createRouter({ now, createId })
    const reply = router.handleDapp(request('connect'), pageSender())
    await vi.waitFor(() => expect(createWindow).toHaveBeenCalled())

    await fakeBrowser.windows.remove(await lastWindowId())

    await expect(reply).resolves.toEqual({
      id: 'page-connect',
      error: RpcError.userRejected,
    })
    await expect(
      router.handleDapp(request('connect'), pageSender())
    ).resolves.toMatchObject({ error: RpcError.userRejected })
    expect(createWindow).toHaveBeenCalledTimes(1)

    clock += 30_000
    void router.handleDapp(request('connect'), pageSender())
    await vi.waitFor(() => expect(createWindow).toHaveBeenCalledTimes(2))
  })

  it('answers 4100 to a sign request from an origin without a grant', async () => {
    const router = createRouter({ now, createId })
    await expect(
      router.handleDapp(
        request('signMessage', { message: 'aGk=' }),
        pageSender()
      )
    ).resolves.toEqual({
      id: 'page-signMessage',
      error: RpcError.unauthorized,
    })
    expect(createWindow).not.toHaveBeenCalled()
  })

  it('answers 4100 when the grant is bound to another address', async () => {
    await seedGrant({ address: OTHER_SOLANA })
    const router = createRouter({ now, createId })
    await expect(
      router.handleDapp(
        request('signTransaction', { transaction: 'AA==' }),
        pageSender()
      )
    ).resolves.toMatchObject({ error: RpcError.unauthorized })
    expect(createWindow).not.toHaveBeenCalled()
  })

  it('answers 4100 when no wallet exists', async () => {
    await browser.storage.local.remove(StorageKeys.addresses)
    const router = createRouter({ now, createId })
    await expect(
      router.handleDapp(request('connect'), pageSender())
    ).resolves.toMatchObject({ error: RpcError.unauthorized })
  })

  it('opens a sign popup for a granted origin and passes the result through', async () => {
    await seedGrant()
    const router = createRouter({ now, createId })
    const reply = router.handleDapp(
      request('signMessage', { message: 'aGk=' }),
      pageSender()
    )
    await vi.waitFor(() => expect(createWindow).toHaveBeenCalled())
    await router.handleApproval(
      { op: 'answer', id: 'id-1', result: { signature: 'c2ln' } },
      popupSender()
    )
    await expect(reply).resolves.toEqual({
      id: 'page-signMessage',
      result: { signature: 'c2ln' },
    })
  })

  it('ignores an answer from a sender that is not an extension page', async () => {
    const router = createRouter({ now, createId })
    void router.handleDapp(request('connect'), pageSender())
    await vi.waitFor(() => expect(createWindow).toHaveBeenCalled())

    const forged = { op: 'answer', id: 'id-1', result: { accounts: [] } }
    expect(router.handleApproval(forged, pageSender())).toBeUndefined()
    expect(
      router.handleApproval(forged, {
        ...popupSender(),
        id: 'another-extension',
      })
    ).toBeUndefined()
    await expect(
      router.handleApproval({ op: 'get', id: 'id-1' }, popupSender())
    ).resolves.toMatchObject({ request: { id: 'id-1' } })
  })

  it('treats ids from a previous worker as expired', async () => {
    const before = createRouter({ now, createId })
    void before.handleDapp(request('connect'), pageSender())
    await vi.waitFor(() => expect(createWindow).toHaveBeenCalled())

    const after = createRouter({ now, createId: () => 'fresh' })
    await expect(
      after.handleApproval({ op: 'get', id: 'id-1' }, popupSender())
    ).resolves.toEqual({ request: null })
    await expect(
      after.handleApproval(
        {
          op: 'answer',
          id: 'id-1',
          result: { accounts: [TEST_ADDRESSES.solana] },
        },
        popupSender()
      )
    ).resolves.toEqual({ ok: false })
    expect(await storedGrants()).toBeUndefined()
  })

  it.each([
    [StorageKeys.activeChain, 'avalanche'],
    [StorageKeys.addresses, { ...TEST_ADDRESSES, solana: OTHER_SOLANA }],
  ])(
    'revokes grants and rejects open requests when %s changes',
    async (key, value) => {
      await seedGrant()
      await browser.storage.local.set({
        [StorageKeys.grants]: [
          ...((await storedGrants()) as Grant[]),
          {
            chain: 'avalanche',
            origin: ORIGIN,
            address: TEST_ADDRESSES.avalanche,
            grantedAt: 1,
          },
        ],
      })
      const sendToTab = vi
        .spyOn(fakeBrowser.tabs, 'sendMessage')
        .mockResolvedValue(undefined)
      const router = createRouter({ now, createId })
      await router.handleDapp(
        request('eth_accounts', [], 'avalanche'),
        pageSender(ORIGIN, 9)
      )
      const reply = router.handleDapp(
        request('signMessage', { message: 'aGk=' }),
        pageSender()
      )
      await vi.waitFor(() => expect(createWindow).toHaveBeenCalled())
      const windowId = await lastWindowId()

      await browser.storage.local.set({ [key]: value })

      await expect(reply).resolves.toEqual({
        id: 'page-signMessage',
        error: RpcError.userRejected,
      })
      expect(await storedGrants()).toEqual([])
      expect(await fakeBrowser.windows.get(windowId)).toBeUndefined()
      await expect(
        router.handleApproval({ op: 'get', id: 'id-1' }, popupSender())
      ).resolves.toEqual({ request: null })
      expect(sendToTab).toHaveBeenCalledWith(7, {
        channel: Channel.content,
        data: { event: 'disconnect', chain: 'solana', data: null },
      })
      expect(sendToTab).toHaveBeenCalledWith(9, {
        channel: Channel.content,
        data: { event: 'accountsChanged', chain: 'avalanche', data: [] },
      })
    }
  )

  it('keeps grants when an unrelated key or an identical value is written', async () => {
    await seedGrant()
    createRouter({ now, createId })
    await browser.storage.local.set({ theme: 'dark' })
    await seedWallet()
    expect(await storedGrants()).toHaveLength(1)
  })

  it('answers chain id, granted accounts and chain switches without a window', async () => {
    await seedGrant({ chain: 'avalanche', address: TEST_ADDRESSES.avalanche })
    const router = createRouter({ now, createId })
    const evm = (method: string, params: unknown = []) =>
      router.handleDapp(request(method, params, 'avalanche'), pageSender())

    await expect(evm('eth_chainId')).resolves.toMatchObject({
      result: '0xa86a',
    })
    await expect(evm('eth_accounts')).resolves.toMatchObject({
      result: [TEST_ADDRESSES.avalanche],
    })
    await expect(
      evm('wallet_switchEthereumChain', [{ chainId: '0xa86a' }])
    ).resolves.toMatchObject({ result: null })
    await expect(
      evm('wallet_switchEthereumChain', [{ chainId: '0x1' }])
    ).resolves.toMatchObject({ error: RpcError.chainNotAllowed })
    await expect(evm('eth_requestAccounts')).resolves.toMatchObject({
      result: [TEST_ADDRESSES.avalanche],
    })
    expect(createWindow).not.toHaveBeenCalled()
  })

  it('answers empty accounts to eth_accounts without a grant', async () => {
    const router = createRouter({ now, createId })
    await expect(
      router.handleDapp(request('eth_accounts', [], 'avalanche'), pageSender())
    ).resolves.toMatchObject({ result: [] })
  })

  it('answers empty accounts to eth_accounts when no wallet exists', async () => {
    await browser.storage.local.remove(StorageKeys.addresses)
    const router = createRouter({ now, createId })
    await expect(
      router.handleDapp(request('eth_accounts', [], 'avalanche'), pageSender())
    ).resolves.toMatchObject({ result: [] })
  })

  it('expires a pending request and closes its window after the ttl', async () => {
    await seedGrant()
    const closeWindow = vi.spyOn(fakeBrowser.windows, 'remove')
    const router = createRouter({ now, createId, pendingTtlMs: 30 })
    const reply = router.handleDapp(
      request('signMessage', { message: 'aGk=' }),
      pageSender()
    )
    await vi.waitFor(() => expect(createWindow).toHaveBeenCalled())
    const windowId = await lastWindowId()

    await expect(reply).resolves.toEqual({
      id: 'page-signMessage',
      error: RpcError.expired,
    })
    await vi.waitFor(() => expect(closeWindow).toHaveBeenCalledWith(windowId))
    await expect(
      router.handleApproval({ op: 'get', id: 'id-1' }, popupSender())
    ).resolves.toEqual({ request: null })
  })

  it('refuses a method sent for the wrong chain', async () => {
    const router = createRouter({ now, createId })
    await expect(
      router.handleDapp(request('connect', {}, 'avalanche'), pageSender())
    ).resolves.toMatchObject({ error: RpcError.unsupported })
  })

  it('removes the grant on disconnect', async () => {
    await seedGrant()
    const router = createRouter({ now, createId })
    await expect(
      router.handleDapp(request('disconnect'), pageSender())
    ).resolves.toMatchObject({ result: null })
    expect(await storedGrants()).toEqual([])
  })
})
