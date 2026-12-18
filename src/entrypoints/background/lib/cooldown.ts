const COOLDOWN_MS = 30_000

export const createCooldown = (now: () => number, durationMs = COOLDOWN_MS) => {
  const until = new Map<string, number>()
  const keyOf = (origin: string, tabId: number | null) =>
    `${origin} ${tabId ?? ''}`

  const start = (origin: string, tabId: number | null) => {
    until.set(keyOf(origin, tabId), now() + durationMs)
  }

  const isActive = (origin: string, tabId: number | null) => {
    const key = keyOf(origin, tabId)
    const end = until.get(key)
    if (end === undefined) return false
    if (now() < end) return true
    until.delete(key)
    return false
  }

  return { start, isActive }
}
