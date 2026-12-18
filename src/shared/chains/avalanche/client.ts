import { createPublicClient, http } from 'viem'
import type { Transport } from 'viem'
import { avalanche } from 'viem/chains'

import { AVALANCHE_CHAIN_ID, ChainDictionary } from '@/shared/config/chains'
import { ChainNotAllowedError } from '@/shared/lib/errors'

export const createAvalancheClient = (
  transport: Transport = http(ChainDictionary.avalanche.rpcUrl)
) => createPublicClient({ chain: avalanche, transport })

export type AvalancheClient = ReturnType<typeof createAvalancheClient>

let activeClient: AvalancheClient | null = null

export const getAvalancheClient = (): AvalancheClient => {
  activeClient ??= createAvalancheClient()
  return activeClient
}

export const setAvalancheTransport = (transport: Transport | null) => {
  activeClient = transport ? createAvalancheClient(transport) : null
}

export const isAvalancheMainnet = async (client: AvalancheClient) =>
  (await client.getChainId()) === AVALANCHE_CHAIN_ID

export const assertAvalancheMainnet = async (client: AvalancheClient) => {
  if (!(await isAvalancheMainnet(client))) throw new ChainNotAllowedError()
}
