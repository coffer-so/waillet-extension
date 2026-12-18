import { bytesToHex, hexToBigInt } from 'viem'
import type { Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import type { PrivateKeyAccount } from 'viem/accounts'

import { AVALANCHE_CHAIN_ID } from '@/shared/config/chains'
import type { DerivedKeys } from '@/shared/types/chain'
import type { EvmTransactionRequest } from '@/shared/types/review'

import { parseEvmTypedData, toTypedDataDefinition } from './typedData'
import type { TransactionStamp } from './types'

export const toAvalancheAccount = (keys: DerivedKeys): PrivateKeyAccount =>
  privateKeyToAccount(bytesToHex(keys.avalanche.privateKey))

export const signEvmTransaction = (
  account: PrivateKeyAccount,
  transaction: EvmTransactionRequest,
  stamp: TransactionStamp
): Promise<Hex> =>
  account.signTransaction({
    type: 'eip1559',
    chainId: AVALANCHE_CHAIN_ID,
    to: transaction.to,
    data: transaction.data,
    value: transaction.value ? hexToBigInt(transaction.value as Hex) : 0n,
    nonce: stamp.nonce,
    gas: stamp.gas,
    maxFeePerGas: stamp.maxFeePerGas,
    maxPriorityFeePerGas: stamp.maxPriorityFeePerGas,
  })

export const signEvmPersonalMessage = (
  account: PrivateKeyAccount,
  message: Hex
): Promise<Hex> => account.signMessage({ message: { raw: message } })

export const signEvmTypedData = (
  account: PrivateKeyAccount,
  json: string
): Promise<Hex> =>
  account.signTypedData(toTypedDataDefinition(parseEvmTypedData(json)))
