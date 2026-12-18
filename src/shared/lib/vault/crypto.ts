export type LockedVault = {
  version: 1
  kdf: 'pbkdf2-sha256'
  iterations: number
  salt: string
  iv: string
  ciphertext: string
}

export const lockVault = async (
  _mnemonic: string,
  _password: string
): Promise<LockedVault> => {
  throw new Error('not implemented')
}

export const unlockVault = async (
  _vault: LockedVault,
  _password: string
): Promise<{ mnemonic: string; keyBytes: Uint8Array }> => {
  throw new Error('not implemented')
}

export const decryptWithKey = async (
  _vault: LockedVault,
  _keyBytes: Uint8Array
): Promise<string> => {
  throw new Error('not implemented')
}
