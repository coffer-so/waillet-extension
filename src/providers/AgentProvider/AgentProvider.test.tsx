import type { ReactNode } from 'react'

import { ed25519 } from '@noble/curves/ed25519.js'
import { act, render, renderHook } from '@testing-library/react'
import { browser } from 'wxt/browser'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { getAgentToken, setAgentToken } from '@/shared/api/instances/agent'
import { mockAgentAdapter } from '@/shared/api/instances/mockAgentAdapter'
import { buildLoginMessage } from '@/shared/api/queries/auth'
import { ApiRoutes } from '@/shared/api/routes'
import { StorageKeys } from '@/shared/lib/messaging/storageKeys'
import { SESSION_LOCKED } from '@/shared/lib/session/events'
import { createFakeKeys, TEST_ADDRESSES } from '@/test-utils/fakes'

import { AgentProvider } from './AgentProvider'
import { useAgent } from './useAgent'

vi.mock('@/shared/lib/session/withKeys', () => ({
  withKeys: vi.fn(async (run) => run(createFakeKeys())),
}))

const NONCE = '0123456789abcdef0123456789abcdef'

const wrapper = (props: { children: ReactNode }) => {
  const { children } = props
  return <AgentProvider>{children}</AgentProvider>
}

const fromBase64 = (value: string) =>
  Uint8Array.from(atob(value), (char) => char.charCodeAt(0))

describe('AgentProvider', () => {
  let restore = () => {}

  beforeEach(async () => {
    await fakeBrowser.storage.local.set({
      [StorageKeys.addresses]: TEST_ADDRESSES,
    })
  })

  afterEach(() => {
    restore()
    setAgentToken(null)
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  const mockBackend = () => {
    let logins = 0
    const mock = mockAgentAdapter((call) => {
      if (call.url === ApiRoutes.challenge) {
        return { status: 200, data: { nonce: NONCE } }
      }
      logins += 1
      return {
        status: 200,
        data: {
          token: `token-${logins}`,
          session: `session-${logins}`,
          history: [['hi', 'hello']],
        },
      }
    })
    restore = mock.restore
    return mock
  }

  it('logs in once for two concurrent ensureLogin calls', async () => {
    const mock = mockBackend()
    const { result } = renderHook(() => useAgent(), { wrapper })

    let tokens: string[] = []
    await act(async () => {
      tokens = await Promise.all([
        result.current.ensureLogin(),
        result.current.ensureLogin(),
      ])
    })

    expect(tokens).toEqual(['token-1', 'token-1'])
    expect(mock.calls.map((call) => call.url)).toEqual([
      ApiRoutes.challenge,
      ApiRoutes.login,
    ])
    expect(result.current.session).toBe('session-1')
    expect(result.current.history).toEqual([['hi', 'hello']])
    expect(getAgentToken()).toBe('token-1')
  })

  it('signs the login message with the Solana key', async () => {
    const mock = mockBackend()
    const { result } = renderHook(() => useAgent(), { wrapper })

    await act(() => result.current.ensureLogin())

    const body = mock.calls[1]?.body as Record<string, string>
    const message = new TextEncoder().encode(
      buildLoginMessage({
        address: TEST_ADDRESSES.solana,
        device: body.device ?? '',
        nonce: NONCE,
      })
    )
    const publicKey = createFakeKeys().solana.secretKey.slice(32)
    expect(body.address).toBe(TEST_ADDRESSES.solana)
    expect(
      ed25519.verify(fromBase64(body.signature ?? ''), message, publicKey)
    ).toBe(true)
  })

  it('reuses the token and logs in again after 14 minutes', async () => {
    const mock = mockBackend()
    const { result } = renderHook(() => useAgent(), { wrapper })

    await act(() => result.current.ensureLogin())
    await act(() => result.current.ensureLogin())
    expect(mock.calls).toHaveLength(2)

    const later = Date.now() + 14 * 60_000 + 1
    vi.spyOn(Date, 'now').mockReturnValue(later)
    let token = ''
    await act(async () => {
      token = await result.current.ensureLogin()
    })

    expect(token).toBe('token-2')
    expect(mock.calls).toHaveLength(4)
  })

  it('keeps the token out of storage', async () => {
    mockBackend()
    const storageSet = vi.spyOn(browser.storage.local, 'set')
    const localSet = vi.spyOn(Storage.prototype, 'setItem')
    const { result } = renderHook(() => useAgent(), { wrapper })

    await act(() => result.current.ensureLogin())

    const written = JSON.stringify(storageSet.mock.calls)
    expect(written).not.toContain('token-1')
    expect(localSet).not.toHaveBeenCalled()
  })

  it('updates the session and clears everything on logout', async () => {
    mockBackend()
    const { result } = renderHook(() => useAgent(), { wrapper })

    await act(() => result.current.ensureLogin())
    act(() => result.current.setSession('session-9'))
    expect(result.current.session).toBe('session-9')

    act(() => result.current.logout())

    expect(result.current.session).toBeNull()
    expect(result.current.history).toEqual([])
    expect(getAgentToken()).toBeNull()
  })

  it('clears the token and conversation on a local vault lock', async () => {
    mockBackend()
    const { result } = renderHook(() => useAgent(), { wrapper })
    await act(() => result.current.ensureLogin())
    expect(getAgentToken()).toBe('token-1')
    act(() => {
      window.dispatchEvent(new Event(SESSION_LOCKED))
    })
    expect(result.current.session).toBeNull()
    expect(result.current.history).toEqual([])
    expect(getAgentToken()).toBeNull()
  })

  it('logs out when the wallet address changes', async () => {
    mockBackend()
    const { result } = renderHook(() => useAgent(), { wrapper })

    await act(() => result.current.ensureLogin())
    await act(() =>
      fakeBrowser.storage.local.set({
        [StorageKeys.addresses]: { ...TEST_ADDRESSES, solana: 'other' },
      })
    )

    expect(result.current.session).toBeNull()
    expect(getAgentToken()).toBeNull()
  })

  it('throws outside the provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const Consumer = () => {
      useAgent()
      return null
    }

    expect(() => render(<Consumer />)).toThrow(/AgentProvider/)
  })
})
