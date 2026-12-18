import {
  generateMnemonic as generateBip39Mnemonic,
  validateMnemonic as validateBip39Mnemonic,
} from '@scure/bip39'
import { wordlist } from '@scure/bip39/wordlists/english.js'

export const generateMnemonic = (): string =>
  generateBip39Mnemonic(wordlist, 128)

export const validateMnemonic = (mnemonic: string): boolean =>
  validateBip39Mnemonic(mnemonic, wordlist)
