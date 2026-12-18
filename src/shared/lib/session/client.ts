import { sendToBackground } from '@/shared/lib/messaging/channels'
import {
  Channel,
  parseSessionReply,
  type SessionMessage,
} from '@/shared/lib/messaging/protocol'

export type SessionClient = {
  get(): Promise<number[] | null>
  set(key: number[]): Promise<void>
  touch(): Promise<void>
  clear(): Promise<void>
}

const send = async (data: SessionMessage) =>
  parseSessionReply(await sendToBackground<unknown>(Channel.session, data))

export const session: SessionClient = {
  get: async () => (await send({ op: 'get' }))?.key ?? null,
  set: async (key) => {
    await send({ op: 'set', key })
  },
  touch: async () => {
    await send({ op: 'touch' })
  },
  clear: async () => {
    await send({ op: 'clear' })
  },
}
