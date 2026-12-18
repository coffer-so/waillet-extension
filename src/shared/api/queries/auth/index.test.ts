import { fakeBrowser } from 'wxt/testing/fake-browser'

import { mockAgentAdapter } from '../../instances/mockAgentAdapter'
import { ApiRoutes } from '../../routes'

import { buildLoginMessage, getDeviceId, login } from './index'

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('buildLoginMessage', () => {
  it('builds the exact login text', () => {
    expect(
      buildLoginMessage({
        address: 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk',
        device: '3f2c1a7e-9b4d-4c8a-a1e2-0f6d5b7c8e9a',
        nonce: '0123456789abcdef0123456789abcdef',
      })
    ).toBe(
      'CWallet login v1\n' +
        'Network: solana:mainnet\n' +
        'Audience: cwallet-agent\n' +
        'Address: HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk\n' +
        'Device: 3f2c1a7e-9b4d-4c8a-a1e2-0f6d5b7c8e9a\n' +
        'Nonce: 0123456789abcdef0123456789abcdef'
    )
  })
})

describe('login', () => {
  let restore = () => {}

  afterEach(() => restore())

  it('posts the challenge, signs the message and posts the login', async () => {
    const mock = mockAgentAdapter((call) =>
      call.url === ApiRoutes.challenge
        ? { status: 200, data: { nonce: 'ab'.repeat(16) } }
        : {
            status: 200,
            data: { token: 'jwt', session: 'session-1', history: [] },
          }
    )
    restore = mock.restore
    const sign = vi.fn(async (_bytes: Uint8Array) => new Uint8Array(64).fill(7))

    const reply = await login({ address: 'addr', device: 'dev', sign })

    expect(reply).toEqual({ token: 'jwt', session: 'session-1', history: [] })
    expect(mock.calls.map((call) => [call.method, call.url])).toEqual([
      ['post', ApiRoutes.challenge],
      ['post', ApiRoutes.login],
    ])
    expect(mock.calls[0]?.body).toEqual({ address: 'addr', device: 'dev' })
    const signed = new TextDecoder().decode(sign.mock.calls[0]?.[0])
    expect(signed).toBe(
      buildLoginMessage({
        address: 'addr',
        device: 'dev',
        nonce: 'ab'.repeat(16),
      })
    )
    const body = mock.calls[1]?.body as Record<string, string>
    expect(body).toMatchObject({
      address: 'addr',
      device: 'dev',
      nonce: 'ab'.repeat(16),
    })
    expect(body.signature).toHaveLength(88)
    expect(body.signature).toBe(btoa(String.fromCharCode(...Array(64).fill(7))))
    expect(mock.calls[1]?.headers.Authorization).toBeUndefined()
  })

  it.each(['', 'line\nAudience: other', 'AB'.repeat(16), 'ab'.repeat(17)])(
    'refuses to sign a malformed challenge nonce %j',
    async (nonce) => {
      const mock = mockAgentAdapter(() => ({ status: 200, data: { nonce } }))
      restore = mock.restore
      const sign = vi.fn(async () => new Uint8Array(64))

      await expect(
        login({ address: 'addr', device: 'dev', sign })
      ).rejects.toThrow()
      expect(sign).not.toHaveBeenCalled()
      expect(mock.calls).toHaveLength(1)
    }
  )
})

describe('getDeviceId', () => {
  it('stores one lowercase UUIDv4 and returns it again', async () => {
    const first = await getDeviceId()
    const second = await getDeviceId()

    expect(first).toMatch(UUID_V4)
    expect(second).toBe(first)
    expect(await fakeBrowser.storage.local.get('deviceId')).toEqual({
      deviceId: first,
    })
  })

  it('keeps an existing device id across reopen', async () => {
    const stored = '3f2c1a7e-9b4d-4c8a-a1e2-0f6d5b7c8e9a'
    await fakeBrowser.storage.local.set({ deviceId: stored })

    expect(await getDeviceId()).toBe(stored)
    expect(await getDeviceId()).toBe(stored)
  })

  it('replaces a malformed device id with a valid one', async () => {
    await fakeBrowser.storage.local.set({ deviceId: 'not-a-uuid' })

    const device = await getDeviceId()

    expect(device).toMatch(UUID_V4)
    expect(await fakeBrowser.storage.local.get('deviceId')).toEqual({
      deviceId: device,
    })
  })

  it('creates one device id when two windows start together', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'locks')
    let tail: Promise<unknown> = Promise.resolve()
    const request = vi.fn((_name: string, run: () => Promise<unknown>) => {
      // Run callbacks one at a time, like the browser lock manager.
      const next = tail.then(run)
      tail = next.catch(() => undefined)
      return next
    })
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: { request },
    })
    try {
      // Separate module instances stand in for the popup and the side panel.
      vi.resetModules()
      const popup = await import('./index')
      vi.resetModules()
      const panel = await import('./index')

      const [first, second] = await Promise.all([
        popup.getDeviceId(),
        panel.getDeviceId(),
      ])

      expect(first).toMatch(UUID_V4)
      expect(second).toBe(first)
      expect(request).toHaveBeenCalledWith(
        'waillet-device-id',
        expect.any(Function)
      )
    } finally {
      if (descriptor) Object.defineProperty(navigator, 'locks', descriptor)
      else Reflect.deleteProperty(navigator, 'locks')
    }
  })
})
