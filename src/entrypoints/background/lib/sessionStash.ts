import type {
  SessionMessage,
  SessionReply,
} from '@/shared/lib/messaging/protocol'

export type SessionStash = { handle(msg: SessionMessage): SessionReply }

export const createSessionStash = (
  _now: () => number,
  _idleMs = 60_000
): SessionStash => {
  throw new Error('not implemented')
}
