import { browser } from 'wxt/browser'

import { ApiRoutes } from '../routes'

import {
  agentApi,
  AgentApiError,
  AuthRequiredError,
  setAgentToken,
  setReloginHandler,
} from './agent'
import { mockAgentAdapter } from './mockAgentAdapter'

describe('agentApi', () => {
  let restore = () => {}

  afterEach(() => {
    restore()
    setAgentToken(null)
    setReloginHandler(null)
    vi.restoreAllMocks()
  })

  it('sends the bearer token from memory', async () => {
    const mock = mockAgentAdapter(() => ({ status: 200, data: {} }))
    restore = mock.restore
    setAgentToken('token-1')

    await agentApi.get(ApiRoutes.wallet)

    expect(mock.calls[0]?.headers.Authorization).toBe('Bearer token-1')
  })

  it('runs relogin once on 401 and retries with the new token', async () => {
    const mock = mockAgentAdapter((call) =>
      call.headers.Authorization === 'Bearer fresh'
        ? { status: 200, data: { ok: true } }
        : { status: 401 }
    )
    restore = mock.restore
    setAgentToken('stale')
    const relogin = vi.fn(async () => 'fresh')
    setReloginHandler(relogin)

    const reply = await agentApi.get(ApiRoutes.wallet)

    expect(reply.data).toEqual({ ok: true })
    expect(relogin).toHaveBeenCalledTimes(1)
    expect(mock.calls.map((call) => call.headers.Authorization)).toEqual([
      'Bearer stale',
      'Bearer fresh',
    ])
  })

  it('surfaces AuthRequiredError when the retry gets 401 again', async () => {
    const mock = mockAgentAdapter(() => ({ status: 401 }))
    restore = mock.restore
    setAgentToken('stale')
    const relogin = vi.fn(async () => 'fresh')
    setReloginHandler(relogin)

    await expect(agentApi.get(ApiRoutes.wallet)).rejects.toBeInstanceOf(
      AuthRequiredError
    )
    expect(relogin).toHaveBeenCalledTimes(1)
    expect(mock.calls).toHaveLength(2)
  })

  it('maps other statuses to AgentApiError with the status', async () => {
    const mock = mockAgentAdapter(() => ({ status: 500 }))
    restore = mock.restore

    const error = await agentApi.get(ApiRoutes.wallet).catch((e) => e)

    expect(error).toBeInstanceOf(AgentApiError)
    expect(error.status).toBe(500)
  })

  it('never writes the token to any storage', async () => {
    const storageSet = vi.spyOn(browser.storage.local, 'set')
    const localSet = vi.spyOn(Storage.prototype, 'setItem')
    const mock = mockAgentAdapter((call) =>
      call.headers.Authorization === 'Bearer secret-fresh'
        ? { status: 200 }
        : { status: 401 }
    )
    restore = mock.restore
    setAgentToken('secret-stale')
    setReloginHandler(async () => 'secret-fresh')

    await agentApi.get(ApiRoutes.wallet)

    expect(storageSet).not.toHaveBeenCalled()
    expect(localSet).not.toHaveBeenCalled()
  })
})
