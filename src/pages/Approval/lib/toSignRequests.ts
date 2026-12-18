import { RpcError } from '@/shared/lib/messaging/protocol'
import type { PendingDappRequest } from '@/shared/lib/messaging/protocol'
import type { RpcErrorShape } from '@/shared/lib/messaging/rpcErrors'
import type { EvmAddress } from '@/shared/types/chain'
import type {
  EvmTransactionRequest,
  RequestSource,
  SignRequest,
  SolanaSignInInput,
} from '@/shared/types/review'

import { INVALID_PARAMS } from '../constants'

type Mapping = { requests: SignRequest[] } | { error: RpcErrorShape }

type MapContext = { source: RequestSource; address: string; origin: string }

type Mapper = (params: unknown, context: MapContext) => Mapping

const AVALANCHE_CHAIN_IDS: readonly unknown[] = ['0xa86a', 43114, '43114']
const HEX = /^0x[0-9a-f]*$/i
const QUANTITY = /^0x[0-9a-f]+$/i
const ADDRESS = /^0x[0-9a-f]{40}$/i

const invalid: Mapping = { error: INVALID_PARAMS }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0

const isHex = (value: unknown): value is EvmAddress =>
  typeof value === 'string' && HEX.test(value)

const isEvmAddress = (value: unknown): value is EvmAddress =>
  typeof value === 'string' && ADDRESS.test(value)

const sameAddress = (a: string, b: string) =>
  a.toLowerCase() === b.toLowerCase()

const toHex = (text: string): EvmAddress =>
  `0x${Array.from(new TextEncoder().encode(text), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('')}`

const originHost = (origin: string) => {
  try {
    return new URL(origin).host
  } catch {
    return ''
  }
}

const solanaTransaction =
  (submit: boolean): Mapper =>
  (params, { source }) => {
    if (!isRecord(params) || !isText(params.transaction)) return invalid
    return {
      requests: [
        {
          kind: 'solana.transaction',
          source,
          transaction: params.transaction,
          submit,
        },
      ],
    }
  }

const signAllTransactions: Mapper = (params, { source }) => {
  if (!isRecord(params) || !Array.isArray(params.transactions)) return invalid
  const transactions: unknown[] = params.transactions
  if (transactions.length === 0 || !transactions.every(isText)) return invalid
  return {
    requests: transactions.map((transaction) => ({
      kind: 'solana.transaction',
      source,
      transaction,
      submit: false,
    })),
  }
}

const signMessage: Mapper = (params, { source }) => {
  if (!isRecord(params) || !isText(params.message)) return invalid
  return {
    requests: [{ kind: 'solana.message', source, message: params.message }],
  }
}

const signIn: Mapper = (params, { source, origin }) => {
  if (!isRecord(params) || !isRecord(params.input)) return invalid
  const input = params.input as SolanaSignInInput
  return {
    requests: [
      {
        kind: 'solana.signIn',
        source,
        input: { ...input, domain: input.domain || originHost(origin) },
      },
    ],
  }
}

const isQuantity = (value: unknown): value is string =>
  typeof value === 'string' && QUANTITY.test(value)

const readOptional = <T extends string>(
  value: unknown,
  accept: (candidate: unknown) => candidate is T
): T | undefined | null => {
  if (value === undefined || value === null) return undefined
  return accept(value) ? value : null
}

const buildEvmTransaction = (
  tx: Record<string, unknown>
): EvmTransactionRequest | null => {
  if (!isEvmAddress(tx.to)) return null
  const data = readOptional(tx.data ?? tx.input, isHex)
  const value = readOptional(tx.value, isQuantity)
  const gas = readOptional(tx.gas, isQuantity)
  if (data === null || value === null || gas === null) return null
  return {
    to: tx.to,
    ...(data !== undefined && { data }),
    ...(value !== undefined && { value }),
    ...(gas !== undefined && { gas }),
  }
}

const sendTransaction: Mapper = (params, { source, address }) => {
  if (!Array.isArray(params) || !isRecord(params[0])) return invalid
  const tx = params[0]
  if (
    tx.from !== undefined &&
    !(isText(tx.from) && sameAddress(tx.from, address))
  )
    return { error: RpcError.unauthorized }
  if (tx.chainId !== undefined && !AVALANCHE_CHAIN_IDS.includes(tx.chainId))
    return { error: RpcError.chainNotAllowed }
  const transaction = buildEvmTransaction(tx)
  if (!transaction) return invalid
  return { requests: [{ kind: 'evm.transaction', source, transaction }] }
}

const personalSign: Mapper = (params, { source, address }) => {
  if (!Array.isArray(params)) return invalid
  const [message, signer] = params as unknown[]
  if (typeof message !== 'string' || !isText(signer)) return invalid
  if (!sameAddress(signer, address)) return { error: RpcError.unauthorized }
  return {
    requests: [
      {
        kind: 'evm.personalSign',
        source,
        message: isHex(message) ? message : toHex(message),
      },
    ],
  }
}

const signTypedData: Mapper = (params, { source, address }) => {
  if (!Array.isArray(params)) return invalid
  const [signer, data] = params as unknown[]
  if (!isText(signer)) return invalid
  if (!sameAddress(signer, address)) return { error: RpcError.unauthorized }
  const typedData = isRecord(data) ? JSON.stringify(data) : data
  if (!isText(typedData)) return invalid
  return { requests: [{ kind: 'evm.typedData', source, typedData }] }
}

const SignMapperDictionary: Partial<
  Record<PendingDappRequest['method'], Mapper>
> = {
  signTransaction: solanaTransaction(false),
  signAndSendTransaction: solanaTransaction(true),
  signAllTransactions,
  signMessage,
  signIn,
  eth_sendTransaction: sendTransaction,
  personal_sign: personalSign,
  eth_signTypedData_v4: signTypedData,
}

export const toSignRequests = (
  pending: PendingDappRequest,
  address: string
): Mapping => {
  const mapper = SignMapperDictionary[pending.method]
  if (!mapper) return { error: RpcError.unsupported }
  const source: RequestSource = {
    type: 'dapp',
    origin: pending.origin,
    requestId: pending.id,
  }
  return mapper(pending.params, { source, address, origin: pending.origin })
}
