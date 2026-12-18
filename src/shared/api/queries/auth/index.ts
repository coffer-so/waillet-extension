import { browser } from 'wxt/browser'

import { StorageKeys } from '@/shared/lib/messaging/storageKeys'
import type { ChallengeReply, LoginReply } from '@/shared/types/agent'

import { agentApi } from '../../instances/agent'
import { ApiRoutes } from '../../routes'

import type {
  ChallengeParams,
  CreateLoginParams,
  LoginMessageParams,
  LoginParams,
} from './types'

export { AuthRequiredError } from '../../instances/agent'
export type * from './types'

export const buildLoginMessage = (params: LoginMessageParams) => {
  const { address, device, nonce } = params
  return [
    'CWallet login v1',
    'Network: solana:mainnet',
    'Audience: cwallet-agent',
    `Address: ${address}`,
    `Device: ${device}`,
    `Nonce: ${nonce}`,
  ].join('\n')
}

const NONCE_PATTERN = /^[0-9a-f]{32}$/

const toBase64 = (bytes: Uint8Array) =>
  btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))

export const getChallenge = async (params: ChallengeParams) => {
  const { data } = await agentApi.post<ChallengeReply>(
    ApiRoutes.challenge,
    params
  )
  return data
}

export const createLogin = async (params: CreateLoginParams) => {
  const { data } = await agentApi.post<LoginReply>(ApiRoutes.login, params)
  return data
}

export const login = async (params: LoginParams) => {
  const { address, device, sign } = params
  const { nonce } = await getChallenge({ address, device })
  if (typeof nonce !== 'string' || !NONCE_PATTERN.test(nonce)) {
    throw new Error('Invalid login challenge')
  }
  const message = buildLoginMessage({ address, device, nonce })
  const signature = await sign(new TextEncoder().encode(message))
  return createLogin({
    address,
    device,
    nonce,
    signature: toBase64(signature),
  })
}

// The backend keys the active chat by (address, device). The id must stay
// stable across reopen, so it must be a valid UUID and created only once.
const DEVICE_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const DEVICE_ID_LOCK = 'waillet-device-id'

const readOrCreateDeviceIdUnlocked = async () => {
  const stored = await browser.storage.local.get(StorageKeys.deviceId)
  const existing = stored[StorageKeys.deviceId]
  if (typeof existing === 'string' && DEVICE_ID_PATTERN.test(existing))
    return existing
  const created = crypto.randomUUID().toLowerCase()
  await browser.storage.local.set({ [StorageKeys.deviceId]: created })
  return created
}

// The popup and side panel can start at the same time. Without the lock each
// could write its own id, and one of them would later lose its chat.
const readOrCreateDeviceId = (): Promise<string> =>
  typeof navigator !== 'undefined' && navigator.locks
    ? navigator.locks.request(DEVICE_ID_LOCK, readOrCreateDeviceIdUnlocked)
    : readOrCreateDeviceIdUnlocked()

let pendingDeviceId: Promise<string> | null = null

export const getDeviceId = () => {
  pendingDeviceId ??= readOrCreateDeviceId().finally(() => {
    pendingDeviceId = null
  })
  return pendingDeviceId
}
