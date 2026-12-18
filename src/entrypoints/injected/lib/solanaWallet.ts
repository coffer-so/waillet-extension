import type {
  SolanaSignAndSendTransactionFeature,
  SolanaSignAndSendTransactionInput,
  SolanaSignInFeature,
  SolanaSignInInput,
  SolanaSignMessageFeature,
  SolanaSignMessageInput,
  SolanaSignTransactionFeature,
  SolanaSignTransactionInput,
} from '@solana/wallet-standard-features'
import type { Wallet, WalletAccount } from '@wallet-standard/base'
import type {
  StandardConnectFeature,
  StandardConnectInput,
  StandardDisconnectFeature,
  StandardEventsFeature,
  StandardEventsListeners,
} from '@wallet-standard/features'
import bs58 from 'bs58'

import { SOLANA_CHAIN } from '@/shared/config/chainIds'
import { RpcError } from '@/shared/lib/messaging/protocol'
import type { SolanaDappParams, SolanaDappResults } from '@/shared/types/dapp'

import { BRAND_ICON } from './brandIcon'
import type { Bridge } from './bridge'

type SolanaMethod = keyof SolanaDappParams

type SolanaFeatures = StandardConnectFeature &
  StandardDisconnectFeature &
  StandardEventsFeature &
  SolanaSignInFeature &
  SolanaSignMessageFeature &
  SolanaSignTransactionFeature &
  SolanaSignAndSendTransactionFeature

const CHAINS = [SOLANA_CHAIN] as const
const TRANSACTION_VERSIONS = ['legacy', 0] as const
const ACCOUNT_FEATURES = [
  'solana:signIn',
  'solana:signMessage',
  'solana:signTransaction',
  'solana:signAndSendTransaction',
] as const

const toBase64 = (bytes: Uint8Array) => {
  let binary = ''
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte)
  })
  return btoa(binary)
}

const fromBase64 = (value: string) =>
  Uint8Array.from(atob(value), (char) => char.charCodeAt(0))

const rpcError = (error: { code: number; message: string }) =>
  Object.assign(new Error(error.message), { code: error.code })

const createAccount = (address: string): WalletAccount => ({
  address,
  publicKey: bs58.decode(address),
  chains: CHAINS,
  features: ACCOUNT_FEATURES,
})

export const createSolanaWallet = (bridge: Bridge): Wallet => {
  let accounts: readonly WalletAccount[] = []
  const listeners = new Set<StandardEventsListeners['change']>()

  const call = async <M extends SolanaMethod>(
    method: M,
    params: SolanaDappParams[M]
  ) => (await bridge.request('solana', method, params)) as SolanaDappResults[M]

  const setAccounts = (addresses: readonly string[]) => {
    const unchanged =
      addresses.length === accounts.length &&
      addresses.every((address, index) => accounts[index]?.address === address)
    if (unchanged) return
    accounts = addresses.map(createAccount)
    listeners.forEach((listener) => listener({ accounts }))
  }

  const assertAccount = (account: WalletAccount) => {
    if (!accounts.some(({ address }) => address === account.address)) {
      throw rpcError(RpcError.unauthorized)
    }
  }

  const assertChain = (chain: string | undefined) => {
    if (chain !== undefined && chain !== SOLANA_CHAIN) {
      throw rpcError(RpcError.chainNotAllowed)
    }
  }

  bridge.onEvent(({ event, chain, data }) => {
    if (chain !== 'solana') return
    if (event === 'disconnect') setAccounts([])
    if (event === 'accountsChanged' && Array.isArray(data)) {
      setAccounts(data.filter((item) => typeof item === 'string'))
    }
  })

  const connect = async (input?: StandardConnectInput) => {
    const params = input?.silent ? { silent: true } : {}
    const result = await call('connect', params)
    setAccounts(result.accounts)
    return { accounts }
  }

  const disconnect = async () => {
    await call('disconnect', {})
    setAccounts([])
  }

  const on: SolanaFeatures['standard:events']['on'] = (event, listener) => {
    if (event !== 'change') return () => {}
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }

  const signIn = async (...inputs: readonly SolanaSignInInput[]) => {
    const outputs = []
    for (const input of inputs) {
      const result = await call('signIn', { input })
      setAccounts([result.address])
      outputs.push({
        account: createAccount(result.address),
        signedMessage: fromBase64(result.signedMessage),
        signature: fromBase64(result.signature),
        signatureType: 'ed25519' as const,
      })
    }
    return outputs
  }

  const signMessage = async (...inputs: readonly SolanaSignMessageInput[]) => {
    const outputs = []
    for (const { account, message } of inputs) {
      assertAccount(account)
      const result = await call('signMessage', { message: toBase64(message) })
      outputs.push({
        signedMessage: message,
        signature: fromBase64(result.signature),
        signatureType: 'ed25519' as const,
      })
    }
    return outputs
  }

  const signTransaction = async (
    ...inputs: readonly SolanaSignTransactionInput[]
  ) => {
    inputs.forEach(({ account, chain }) => {
      assertAccount(account)
      assertChain(chain)
    })
    if (inputs.length === 1 && inputs[0]) {
      const result = await call('signTransaction', {
        transaction: toBase64(inputs[0].transaction),
      })
      return [{ signedTransaction: fromBase64(result.signedTransaction) }]
    }
    const result = await call('signAllTransactions', {
      transactions: inputs.map(({ transaction }) => toBase64(transaction)),
    })
    return result.signedTransactions.map((signed) => ({
      signedTransaction: fromBase64(signed),
    }))
  }

  const signAndSendTransaction = async (
    ...inputs: readonly SolanaSignAndSendTransactionInput[]
  ) => {
    const outputs = []
    for (const { account, chain, transaction } of inputs) {
      assertAccount(account)
      assertChain(chain)
      const result = await call('signAndSendTransaction', {
        transaction: toBase64(transaction),
      })
      outputs.push({ signature: bs58.decode(result.signature) })
    }
    return outputs
  }

  const features: SolanaFeatures = {
    'standard:connect': { version: '1.0.0', connect },
    'standard:disconnect': { version: '1.0.0', disconnect },
    'standard:events': { version: '1.0.0', on },
    'solana:signIn': { version: '1.0.0', signIn },
    'solana:signMessage': { version: '1.0.0', signMessage },
    'solana:signTransaction': {
      version: '1.0.0',
      supportedTransactionVersions: TRANSACTION_VERSIONS,
      signTransaction,
    },
    'solana:signAndSendTransaction': {
      version: '1.0.0',
      supportedTransactionVersions: TRANSACTION_VERSIONS,
      signAndSendTransaction,
    },
  }

  return {
    version: '1.0.0',
    name: 'Waillet',
    icon: BRAND_ICON,
    chains: CHAINS,
    features,
    get accounts() {
      return accounts
    },
  }
}
