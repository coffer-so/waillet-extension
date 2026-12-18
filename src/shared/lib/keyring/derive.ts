import { ed25519 } from '@noble/curves/ed25519.js'
import { HDKey as Bip32Key } from '@scure/bip32'
import { mnemonicToSeedSync } from '@scure/bip39'
import bs58 from 'bs58'
import { HDKey as Slip10Key } from 'micro-key-producer/slip10.js'
import { privateKeyToAddress } from 'viem/accounts'

import type { DerivedKeys } from '@/shared/types/chain'

const SOLANA_PATH = "m/44'/501'/0'/0'"
const EVM_PATH = "m/44'/60'/0'/0/0"

const toHex = (bytes: Uint8Array): `0x${string}` =>
  `0x${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`

const deriveSolana = (seed: Uint8Array): DerivedKeys['solana'] => {
  const node = Slip10Key.fromMasterSeed(seed).derive(SOLANA_PATH)
  const publicKey = ed25519.getPublicKey(node.privateKey)
  const secretKey = new Uint8Array(64)
  secretKey.set(node.privateKey, 0)
  secretKey.set(publicKey, 32)
  node.privateKey.fill(0)
  node.chainCode.fill(0)
  return { address: bs58.encode(publicKey), secretKey }
}

const deriveAvalanche = (seed: Uint8Array): DerivedKeys['avalanche'] => {
  const node = Bip32Key.fromMasterSeed(seed).derive(EVM_PATH)
  if (!node.privateKey) throw new Error('EVM key derivation failed')
  const privateKey = Uint8Array.from(node.privateKey)
  node.wipePrivateData()
  return { address: privateKeyToAddress(toHex(privateKey)), privateKey }
}

export const deriveKeys = (mnemonic: string): DerivedKeys => {
  const seed = mnemonicToSeedSync(mnemonic)
  try {
    return { solana: deriveSolana(seed), avalanche: deriveAvalanche(seed) }
  } finally {
    seed.fill(0)
  }
}
