import type {
  SessionMessage,
  SessionReply,
} from '@/shared/lib/messaging/protocol'

export type SessionStash = {
  handle(msg: SessionMessage): SessionReply
  sweep(): void
}

export const createSessionStash = (
  now: () => number,
  idleMs = 60_000
): SessionStash => {
  let key: Uint8Array | null = null
  let lastActivity = 0

  const wipe = () => {
    key?.fill(0)
    key = null
  }

  const live = () => {
    const elapsed = now() - lastActivity
    if (key && elapsed >= 0 && elapsed <= idleMs) return key
    wipe()
    return null
  }

  const handle = (msg: SessionMessage): SessionReply => {
    switch (msg.op) {
      case 'get': {
        const current = live()
        return { key: current ? Array.from(current) : null }
      }
      case 'set':
        wipe()
        key = Uint8Array.from(msg.key)
        lastActivity = now()
        return { key: null }
      case 'touch':
        if (live()) lastActivity = now()
        return { key: null }
      case 'clear':
        wipe()
        return { key: null }
    }
  }

  const sweep = () => {
    live()
  }

  return { handle, sweep }
}
