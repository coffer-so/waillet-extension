import { LockedError } from '@/shared/lib/errors'
import { deriveKeys } from '@/shared/lib/keyring/derive'
import { decryptWithKey } from '@/shared/lib/vault/crypto'
import { readVault } from '@/shared/lib/vault/store'
import type { DerivedKeys } from '@/shared/types/chain'

import { session } from './client'

const readMnemonic = async () => {
  const stashed = await session.get()
  if (!stashed) throw new LockedError()
  const vault = await readVault()
  if (!vault) throw new LockedError()
  return decryptWithKey(vault, stashed).catch(async () => {
    await session.clear()
    throw new LockedError()
  })
}

export const withKeys = async <T>(
  run: (keys: DerivedKeys) => Promise<T>
): Promise<T> => {
  const keys = deriveKeys(await readMnemonic())
  try {
    return await run(keys)
  } finally {
    keys.solana.secretKey.fill(0)
    keys.avalanche.privateKey.fill(0)
  }
}
