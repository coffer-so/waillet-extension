import { AxiosError, AxiosHeaders } from 'axios'
import type { AxiosAdapter, AxiosResponse } from 'axios'

import { agentApi } from './agent'

export type MockAgentCall = {
  method: string
  url: string
  body: unknown
  headers: Record<string, unknown>
}

export type MockAgentReply = {
  status: number
  data?: unknown
  headers?: Record<string, string>
}

const parseBody = (data: unknown) =>
  typeof data === 'string' && data.length > 0 ? JSON.parse(data) : data

export const mockAgentAdapter = (
  handler: (call: MockAgentCall) => MockAgentReply | Promise<MockAgentReply>
) => {
  const calls: MockAgentCall[] = []
  const adapter: AxiosAdapter = async (config) => {
    const call: MockAgentCall = {
      method: (config.method ?? 'get').toLowerCase(),
      url: config.url ?? '',
      body: parseBody(config.data),
      headers: AxiosHeaders.from(config.headers).toJSON(),
    }
    calls.push(call)
    const reply = await handler(call)
    const response: AxiosResponse = {
      data: reply.data ?? { error: reply.status },
      status: reply.status,
      statusText: String(reply.status),
      headers: reply.headers ?? {},
      config,
    }
    if (reply.status >= 400) {
      throw new AxiosError(
        `Request failed with status code ${reply.status}`,
        AxiosError.ERR_BAD_RESPONSE,
        config,
        null,
        response
      )
    }
    return response
  }
  agentApi.defaults.adapter = adapter
  return {
    calls,
    restore: () => {
      agentApi.defaults.adapter = 'fetch'
    },
  }
}
