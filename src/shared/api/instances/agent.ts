import axios, { AxiosHeaders } from 'axios'

import { Env } from '@/shared/config/env'

import { ApiRoutes } from '../routes'

declare module 'axios' {
  interface AxiosRequestConfig {
    reloginAttempted?: boolean
  }
}

export class AuthRequiredError extends Error {
  override name = 'AuthRequiredError'
  constructor(message = 'Sign in to the agent again') {
    super(message)
  }
}

export class AgentApiError extends Error {
  override name = 'AgentApiError'
  readonly status: number
  readonly retryAfterMs: number | null
  constructor(status: number, retryAfterMs: number | null = null) {
    super(`Agent request failed with status ${status}`)
    this.status = status
    this.retryAfterMs = retryAfterMs
  }
}

const parseRetryAfter = (value: unknown) => {
  const seconds = Number(typeof value === 'string' ? value : NaN)
  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : null
}

type ReloginHandler = () => Promise<string>

let token: string | null = null
let reloginHandler: ReloginHandler | null = null

export const getAgentToken = () => token

export const setAgentToken = (next: string | null) => {
  token = next
}

export const setReloginHandler = (handler: ReloginHandler | null) => {
  reloginHandler = handler
}

const authRoutes: string[] = [ApiRoutes.challenge, ApiRoutes.login]

const isAuthRoute = (url: string | undefined) =>
  url !== undefined && authRoutes.includes(url)

export const agentApi = axios.create({
  baseURL: Env.agentApiUrl,
  adapter: 'fetch',
  fetchOptions: {
    redirect: 'error',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  },
  headers: { 'Content-Type': 'application/json' },
})

agentApi.interceptors.request.use((config) => {
  if (token && !isAuthRoute(config.url)) {
    config.headers.set('Authorization', `Bearer ${token}`)
  }
  return config
})

agentApi.interceptors.response.use(undefined, async (error: unknown) => {
  if (!axios.isAxiosError(error) || !error.config || !error.response) {
    throw error
  }
  const { config, response } = error
  if (response.status !== 401)
    throw new AgentApiError(
      response.status,
      parseRetryAfter(
        AxiosHeaders.from(response.headers as AxiosHeaders).get('retry-after')
      )
    )
  if (config.reloginAttempted || !reloginHandler || isAuthRoute(config.url)) {
    throw new AuthRequiredError()
  }
  // A request sent with a token that was since replaced or cleared belongs to
  // an earlier login, possibly another wallet. Never replay it.
  const sent = AxiosHeaders.from(config.headers as AxiosHeaders).get(
    'Authorization'
  )
  if (!token || sent !== `Bearer ${token}`) throw new AuthRequiredError()
  config.reloginAttempted = true
  token = await reloginHandler()
  return agentApi.request(config)
})
