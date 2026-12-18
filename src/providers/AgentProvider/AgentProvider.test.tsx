import type { ReactNode } from 'react'

import { ed25519 } from '@noble/curves/ed25519.js'
import { act, render, renderHook } from '@testing-library/react'
import { browser } from 'wxt/browser'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import {
  agentApi,
  AuthRequiredError,
  getAgentToken,
  setAgentToken,
} from '@/shared/api/instances/agent'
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

  it('keeps the same chat and full history across a login refresh', async () => {
    const pairs = Array.from({ length: 24 }, (_, index): [string, string] => [
      `q${index}`,
      `a${index}`,
    ])
    const mock = mockAgentAdapter((call) =>
      call.url === ApiRoutes.challenge
        ? { status: 200, data: { nonce: NONCE } }
        : {
            status: 200,
            data: { token: 'token', session: 'session-1', history: pairs },
          }
    )
    restore = mock.restore
    const { result } = renderHook(() => useAgent(), { wrapper })

    await act(() => result.current.ensureLogin())
    await act(() => result.current.reloadLogin())

    expect(result.current.session).toBe('session-1')
    expect(result.current.history).toEqual(pairs)
    const devices = mock.calls
      .filter((call) => call.url === ApiRoutes.login)
      .map((call) => (call.body as Record<string, string>).device)
    expect(new Set(devices).size).toBe(1)
  })

  it('keeps only well-formed pairs and at most 24 of them', async () => {
    const pairs = Array.from({ length: 26 }, (_, index): [string, string] => [
      `q${index}`,
      `a${index}`,
    ])
    const mock = mockAgentAdapter((call) =>
      call.url === ApiRoutes.challenge
        ? { status: 200, data: { nonce: NONCE } }
        : {
            status: 200,
            data: {
              token: 'token',
              session: 'session-1',
              history: [['only-answer'], [1, 'x'], ...pairs, 'bad'],
            },
          }
    )
    restore = mock.restore
    const { result } = renderHook(() => useAgent(), { wrapper })

    await act(() => result.current.ensureLogin())

    expect(result.current.history).toEqual(pairs.slice(-24))
  })

  it('drops the old history when a new chat session starts', async () => {
    mockBackend()
    const { result } = renderHook(() => useAgent(), { wrapper })
    await act(() => result.current.ensureLogin())
    expect(result.current.history).toEqual([['hi', 'hello']])

    act(() => result.current.setSession('session-1'))
    expect(result.current.history).toEqual([['hi', 'hello']])

    act(() => result.current.setSession('session-new'))
    expect(result.current.session).toBe('session-new')
    expect(result.current.history).toEqual([])
  })

  it('ignores a late session after logout', async () => {
    mockBackend()
    const { result } = renderHook(() => useAgent(), { wrapper })
    await act(() => result.current.ensureLogin())
    act(() => result.current.logout())

    act(() => result.current.setSession('session-late'))

    expect(result.current.session).toBeNull()
  })

  it('discards a login that finishes after the wallet changed', async () => {
    let switchWallet = () => {}
    const mock = mockAgentAdapter(async (call) => {
      if (call.url === ApiRoutes.challenge)
        return { status: 200, data: { nonce: NONCE } }
      // Replace the address without the change event reaching the provider.
      switchWallet()
      return {
        status: 200,
        data: { token: 'token-a', session: 'session-a', history: [] },
      }
    })
    restore = mock.restore
    const { result } = renderHook(() => useAgent(), { wrapper })
    switchWallet = () => {
      vi.spyOn(browser.storage.local, 'get').mockImplementation(async () => ({
        [StorageKeys.addresses]: { ...TEST_ADDRESSES, solana: 'other' },
      }))
    }

    let error: unknown
    await act(async () => {
      error = await result.current.ensureLogin().catch((caught) => caught)
    })

    expect(error).toBeInstanceOf(AuthRequiredError)
    expect(result.current.session).toBeNull()
    expect(getAgentToken()).toBeNull()
  })

  it('does not replay a 401 into a different chat session', async () => {
    let logins = 0
    const mock = mockAgentAdapter((call) => {
      if (call.url === ApiRoutes.challenge)
        return { status: 200, data: { nonce: NONCE } }
      if (call.url === ApiRoutes.login) {
        logins += 1
        return {
          status: 200,
          data: {
            token: `token-${logins}`,
            session: `session-${logins}`,
            history: [],
          },
        }
      }
      return { status: 401 }
    })
    restore = mock.restore
    const { result } = renderHook(() => useAgent(), { wrapper })
    await act(() => result.current.ensureLogin())

    let error: unknown
    await act(async () => {
      error = await agentApi
        .post(ApiRoutes.chat, { session: 'session-1' })
        .catch((caught) => caught)
    })

    expect(error).toBeInstanceOf(AuthRequiredError)
    expect(result.current.session).toBe('session-2')
    expect(
      mock.calls.filter((call) => call.url === ApiRoutes.chat)
    ).toHaveLength(1)
  })

  it('replays a 401 once when the same chat continues', async () => {
    let logins = 0
    const mock = mockAgentAdapter((call) => {
      if (call.url === ApiRoutes.challenge)
        return { status: 200, data: { nonce: NONCE } }
      if (call.url === ApiRoutes.login) {
        logins += 1
        return {
          status: 200,
          data: { token: `token-${logins}`, session: 'session-1', history: [] },
        }
      }
      return call.headers.Authorization === 'Bearer token-2'
        ? { status: 200, data: { ok: true } }
        : { status: 401 }
    })
    restore = mock.restore
    const { result } = renderHook(() => useAgent(), { wrapper })
    await act(() => result.current.ensureLogin())

    let reply: unknown
    await act(async () => {
      reply = (await agentApi.post(ApiRoutes.chat, { session: 'session-1' }))
        .data
    })

    expect(reply).toEqual({ ok: true })
    expect(result.current.session).toBe('session-1')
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
