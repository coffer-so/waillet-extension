import { LockedError } from '@/shared/lib/errors'

import { assertUnlocked } from './assertUnlocked'
import { session } from './client'

describe('assertUnlocked', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('throws LockedError when the stash has expired', async () => {
    vi.spyOn(session, 'get').mockResolvedValue(null)
    await expect(assertUnlocked()).rejects.toBeInstanceOf(LockedError)
  })

  it('resolves while the stash holds a key', async () => {
    vi.spyOn(session, 'get').mockResolvedValue(
      await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
        'decrypt',
      ])
    )
    await expect(assertUnlocked()).resolves.toBeUndefined()
  })
})
