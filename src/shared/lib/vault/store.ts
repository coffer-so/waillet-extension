import type { LockedVault } from './crypto'

export const readVault = async (): Promise<LockedVault | null> => {
  throw new Error('not implemented')
}

export const writeVault = async (_vault: LockedVault): Promise<void> => {
  throw new Error('not implemented')
}

export const clearVault = async (): Promise<void> => {
  throw new Error('not implemented')
}
