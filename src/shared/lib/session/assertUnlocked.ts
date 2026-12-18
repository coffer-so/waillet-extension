import { LockedError } from '@/shared/lib/errors'

import { session } from './client'

export const assertUnlocked = async (): Promise<void> => {
  const stashed = await session.get()
  if (!stashed) throw new LockedError()
  stashed.fill(0)
}
