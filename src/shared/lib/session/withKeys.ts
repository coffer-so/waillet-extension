import type { DerivedKeys } from '@/shared/types/chain'

export const withKeys = async <T>(
  _run: (keys: DerivedKeys) => Promise<T>
): Promise<T> => {
  throw new Error('not implemented')
}
