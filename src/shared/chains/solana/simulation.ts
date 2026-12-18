import { PublicKey } from '@solana/web3.js'
import type {
  AccountInfo,
  AddressLookupTableAccount,
  Connection,
  MessageAccountKeys,
  SimulatedTransactionAccountInfo,
  VersionedMessage,
  VersionedTransaction,
} from '@solana/web3.js'

import { fromBase64 } from './encoding'
import type { AccountSnapshot, SimulationResult } from './types'

const resolveAccountKeys = async (
  connection: Connection,
  message: VersionedMessage
): Promise<MessageAccountKeys | null> => {
  if (message.version !== 0) {
    return message.getAccountKeys()
  }
  const tables = await Promise.all(
    message.addressTableLookups.map(
      async (lookup) =>
        (await connection.getAddressLookupTable(lookup.accountKey)).value
    )
  )
  const resolved = tables.filter(
    (table): table is AddressLookupTableAccount => table !== null
  )
  if (resolved.length !== tables.length) {
    return null
  }
  try {
    return message.getAccountKeys({ addressLookupTableAccounts: resolved })
  } catch {
    return null
  }
}

const fromAccountInfo = (
  info: AccountInfo<Uint8Array> | null | undefined
): AccountSnapshot | null =>
  info
    ? {
        owner: info.owner.toBase58(),
        lamports: BigInt(info.lamports),
        data: Uint8Array.from(info.data),
      }
    : null

const fromSimulated = (
  info: SimulatedTransactionAccountInfo | null | undefined
): AccountSnapshot | null => {
  if (!info) {
    return null
  }
  const [data, encoding] = info.data
  if (encoding !== 'base64' || data === undefined) {
    throw new Error('Unexpected simulated account encoding')
  }
  return {
    owner: info.owner,
    lamports: BigInt(info.lamports),
    data: fromBase64(data),
  }
}

const allAddresses = (keys: MessageAccountKeys) =>
  Array.from({ length: keys.length }, (_, index) =>
    keys.get(index)?.toBase58()
  ).filter((key): key is string => key !== undefined)

const writableAddresses = (
  message: VersionedMessage,
  keys: MessageAccountKeys
) => {
  const addresses: string[] = []
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys.get(index)
    if (key && message.isAccountWritable(index)) {
      addresses.push(key.toBase58())
    }
  }
  return addresses
}

export const simulateSolanaTransaction = async (
  connection: Connection,
  transaction: VersionedTransaction,
  owner: string
): Promise<SimulationResult> => {
  const keys = await resolveAccountKeys(connection, transaction.message)
  if (!keys) {
    return { status: 'undetermined', reason: 'lookupTableUnavailable' }
  }
  const addresses = [
    ...new Set([owner, ...writableAddresses(transaction.message, keys)]),
  ]
  const pre = await connection.getMultipleAccountsInfo(
    addresses.map((address) => new PublicKey(address)),
    'confirmed'
  )
  const { value } = await connection.simulateTransaction(transaction, {
    sigVerify: false,
    replaceRecentBlockhash: true,
    commitment: 'confirmed',
    accounts: { encoding: 'base64', addresses },
  })
  if (value.err) {
    return { status: 'wouldFail', error: JSON.stringify(value.err) }
  }
  const post = value.accounts
  if (!post || post.length !== addresses.length) {
    return { status: 'undetermined', reason: 'simulationAccountsMissing' }
  }
  return {
    status: 'ok',
    keys: allAddresses(keys),
    changes: addresses.map((address, index) => ({
      address,
      pre: fromAccountInfo(pre[index]),
      post: fromSimulated(post[index]),
    })),
  }
}
