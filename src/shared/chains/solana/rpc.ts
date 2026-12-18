import { Connection } from '@solana/web3.js'

import { ChainDictionary, SOLANA_GENESIS_HASH } from '@/shared/config/chains'

import { RpcFailureReason } from './constants'

export class WrongNetworkError extends Error {
  override name = 'WrongNetworkError'
  constructor(message: string = RpcFailureReason.wrongNetwork) {
    super(message)
  }
}

const verified = new WeakSet<Connection>()
let shared: Connection | null = null

export const createConnection = (): Connection =>
  new Connection(ChainDictionary.solana.rpcUrl, 'confirmed')

export const getConnection = (): Connection => {
  shared ??= createConnection()
  return shared
}

export const assertMainnet = async (connection: Connection): Promise<void> => {
  if (verified.has(connection)) {
    return
  }
  const genesisHash = await connection.getGenesisHash()
  if (genesisHash !== SOLANA_GENESIS_HASH) {
    throw new WrongNetworkError()
  }
  verified.add(connection)
}
