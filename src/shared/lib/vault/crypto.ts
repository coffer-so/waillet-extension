export type LockedVault = {
  version: 1
  kdf: 'pbkdf2-sha256'
  iterations: number
  salt: string
  iv: string
  ciphertext: string
}

export class WrongPasswordError extends Error {
  override name = 'WrongPasswordError'
  constructor(message = 'Wrong password') {
    super(message)
  }
}

const ITERATIONS = 600_000
const SALT_BYTES = 16
const IV_BYTES = 12
const AAD = new TextEncoder().encode('cwallet-vault-v1')

const subtle = () => globalThis.crypto.subtle

const randomBytes = (length: number) =>
  globalThis.crypto.getRandomValues(new Uint8Array(length))

const toBase64 = (bytes: Uint8Array) => {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

const fromBase64 = (value: string) =>
  Uint8Array.from(atob(value), (char) => char.charCodeAt(0))

const deriveVaultKey = async (
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number
) => {
  const passwordBytes = new TextEncoder().encode(password)
  try {
    const baseKey = await subtle().importKey(
      'raw',
      passwordBytes,
      'PBKDF2',
      false,
      ['deriveKey']
    )
    return await subtle().deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    )
  } finally {
    passwordBytes.fill(0)
  }
}

const decrypt = async (vault: LockedVault, key: CryptoKey) => {
  const plain = new Uint8Array(
    await subtle().decrypt(
      { name: 'AES-GCM', iv: fromBase64(vault.iv), additionalData: AAD },
      key,
      fromBase64(vault.ciphertext)
    )
  )
  try {
    return new TextDecoder().decode(plain)
  } finally {
    plain.fill(0)
  }
}

export const lockVault = async (
  mnemonic: string,
  password: string
): Promise<LockedVault> => {
  const salt = randomBytes(SALT_BYTES)
  const iv = randomBytes(IV_BYTES)
  const key = await deriveVaultKey(password, salt, ITERATIONS)
  const plain = new TextEncoder().encode(mnemonic)
  try {
    const ciphertext = await subtle().encrypt(
      { name: 'AES-GCM', iv, additionalData: AAD },
      key,
      plain
    )
    return {
      version: 1,
      kdf: 'pbkdf2-sha256',
      iterations: ITERATIONS,
      salt: toBase64(salt),
      iv: toBase64(iv),
      ciphertext: toBase64(new Uint8Array(ciphertext)),
    }
  } finally {
    plain.fill(0)
  }
}

export const unlockVault = async (
  vault: LockedVault,
  password: string
): Promise<{ mnemonic: string; keyBytes: Uint8Array }> => {
  const key = await deriveVaultKey(
    password,
    fromBase64(vault.salt),
    vault.iterations
  )
  let mnemonic: string
  try {
    mnemonic = await decrypt(vault, key)
  } catch {
    throw new WrongPasswordError()
  }
  const keyBytes = new Uint8Array(await subtle().exportKey('raw', key))
  return { mnemonic, keyBytes }
}

export const decryptWithKey = async (
  vault: LockedVault,
  keyBytes: Uint8Array
): Promise<string> => {
  const raw = Uint8Array.from(keyBytes)
  try {
    const key = await subtle().importKey('raw', raw, 'AES-GCM', false, [
      'decrypt',
    ])
    return await decrypt(vault, key)
  } finally {
    raw.fill(0)
  }
}
