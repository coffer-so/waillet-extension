import { TEST_MNEMONIC } from '@/test-utils/fakes'

import {
  decryptWithKey,
  lockVault,
  unlockVault,
  WrongPasswordError,
} from './crypto'

const fromBase64 = (value: string) =>
  Uint8Array.from(atob(value), (char) => char.charCodeAt(0))

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))

describe('vault crypto', () => {
  it('round-trips the mnemonic with the right password', async () => {
    const vault = await lockVault(TEST_MNEMONIC, 'pw')
    const { mnemonic, key } = await unlockVault(vault, 'pw')
    expect(mnemonic).toBe(TEST_MNEMONIC)
    expect(key.extractable).toBe(false)
    await expect(crypto.subtle.exportKey('raw', key)).rejects.toThrow()
  })

  it('rejects a wrong password with WrongPasswordError', async () => {
    const vault = await lockVault(TEST_MNEMONIC, 'pw')
    await expect(unlockVault(vault, 'nope')).rejects.toBeInstanceOf(
      WrongPasswordError
    )
  })

  it('rejects a tampered ciphertext byte', async () => {
    const vault = await lockVault(TEST_MNEMONIC, 'pw')
    const bytes = fromBase64(vault.ciphertext)
    bytes[0] = (bytes[0] ?? 0) ^ 1
    await expect(
      unlockVault({ ...vault, ciphertext: toBase64(bytes) }, 'pw')
    ).rejects.toThrow()
  })

  it('uses a fresh salt and iv on every lock', async () => {
    const first = await lockVault(TEST_MNEMONIC, 'pw')
    const second = await lockVault(TEST_MNEMONIC, 'pw')
    expect(first.salt).not.toBe(second.salt)
    expect(first.iv).not.toBe(second.iv)
    expect(fromBase64(first.salt)).toHaveLength(16)
    expect(fromBase64(first.iv)).toHaveLength(12)
  })

  it('records the KDF parameters', async () => {
    const vault = await lockVault(TEST_MNEMONIC, 'pw')
    expect(vault.version).toBe(1)
    expect(vault.iterations).toBe(600000)
    expect(vault.kdf).toBe('pbkdf2-sha256')
  })

  it('decrypts with a non-extractable handle', async () => {
    const vault = await lockVault(TEST_MNEMONIC, 'pw')
    const { key } = await unlockVault(vault, 'pw')
    await expect(decryptWithKey(vault, key)).resolves.toBe(TEST_MNEMONIC)
  })

  it('rejects decryption with a wrong key', async () => {
    const vault = await lockVault(TEST_MNEMONIC, 'pw')
    await expect(
      decryptWithKey(
        vault,
        await crypto.subtle.generateKey(
          { name: 'AES-GCM', length: 256 },
          false,
          ['decrypt']
        )
      )
    ).rejects.toThrow()
  })

  it('rejects decryption of tampered data with the right key', async () => {
    const vault = await lockVault(TEST_MNEMONIC, 'pw')
    const { key } = await unlockVault(vault, 'pw')
    const iv = fromBase64(vault.iv)
    iv[0] = (iv[0] ?? 0) ^ 1
    await expect(
      decryptWithKey({ ...vault, iv: toBase64(iv) }, key)
    ).rejects.toThrow()
  })
})
