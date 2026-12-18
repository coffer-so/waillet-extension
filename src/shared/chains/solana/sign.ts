import { ed25519 } from '@noble/curves/ed25519.js'
import { Keypair, PublicKey } from '@solana/web3.js'
import type { VersionedTransaction } from '@solana/web3.js'

const seedOf = (secretKey: Uint8Array) => secretKey.subarray(0, 32)

export const assertSigner = (secretKey: Uint8Array, address: string) => {
  const publicKey = new PublicKey(
    ed25519.getPublicKey(seedOf(secretKey))
  ).toBase58()
  if (publicKey !== address) {
    throw new Error('Signing key does not match the wallet address')
  }
}

export const signSolanaTransaction = (
  transaction: VersionedTransaction,
  secretKey: Uint8Array
) => {
  transaction.sign([Keypair.fromSecretKey(secretKey)])
}

export const signSolanaMessage = (
  message: Uint8Array,
  secretKey: Uint8Array
): Uint8Array => ed25519.sign(message, seedOf(secretKey))
