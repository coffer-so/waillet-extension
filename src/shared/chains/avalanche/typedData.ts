import { isAddress, isHex } from 'viem'
import type { TypedDataDefinition, TypedDataDomain } from 'viem'
import { z } from 'zod'

import { AVALANCHE_CHAIN_ID } from '@/shared/config/chains'
import { ChainNotAllowedError } from '@/shared/lib/errors'

const TypedDataSchema = z.object({
  types: z.record(
    z.string(),
    z.array(z.object({ name: z.string(), type: z.string() }))
  ),
  primaryType: z.string(),
  domain: z.object({
    name: z.string().optional(),
    version: z.string().optional(),
    chainId: z.union([z.number(), z.string()]).optional(),
    verifyingContract: z.string().optional(),
    salt: z.string().optional(),
  }),
  message: z.record(z.string(), z.unknown()),
})

export type EvmTypedData = {
  domain: TypedDataDomain & { chainId: number }
  types: Record<string, { name: string; type: string }[]>
  primaryType: string
  message: Record<string, unknown>
}

const toChainId = (value: number | string | undefined) => {
  if (value === undefined) return null
  try {
    return Number(BigInt(value))
  } catch {
    return null
  }
}

const readJson = (json: string): unknown => {
  try {
    return JSON.parse(json)
  } catch {
    throw new Error('Invalid typed data')
  }
}

export const parseEvmTypedData = (json: string): EvmTypedData => {
  const parsed = TypedDataSchema.safeParse(readJson(json))
  if (!parsed.success) throw new Error('Invalid typed data')
  const { domain } = parsed.data
  if (toChainId(domain.chainId) !== AVALANCHE_CHAIN_ID)
    throw new ChainNotAllowedError()
  const { name, version, verifyingContract, salt } = domain
  if (verifyingContract !== undefined && !isAddress(verifyingContract))
    throw new Error('Invalid typed data')
  if (salt !== undefined && !isHex(salt)) throw new Error('Invalid typed data')
  return {
    ...parsed.data,
    domain: {
      name,
      version,
      chainId: AVALANCHE_CHAIN_ID,
      verifyingContract,
      salt,
    },
  }
}

export const toTypedDataDefinition = (
  typedData: EvmTypedData
): TypedDataDefinition<Record<string, unknown>, string> => ({
  domain: typedData.domain,
  types: typedData.types,
  primaryType: typedData.primaryType,
  message: typedData.message,
})
