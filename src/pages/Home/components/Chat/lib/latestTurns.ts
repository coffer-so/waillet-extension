import type { ChatEntry } from '../constants'

const VISIBLE_TURNS = 3

export const latestTurns = (entries: ChatEntry[]) => {
  const starts = entries.flatMap((entry, index) =>
    entry.role === 'user' ? [index] : []
  )
  if (starts.length <= VISIBLE_TURNS) return entries
  return entries.slice(starts[starts.length - VISIBLE_TURNS])
}
