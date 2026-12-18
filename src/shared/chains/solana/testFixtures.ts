import {
  PublicKey,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'
import type {
  AccountInfo,
  AddressLookupTableAccount,
  Connection,
  TransactionInstruction,
} from '@solana/web3.js'
import { vi } from 'vitest'

import { SOLANA_GENESIS_HASH } from '@/shared/config/chains'

import { TOKEN_PROGRAM_ID, TokenLayout } from './constants'
import { toBase64 } from './encoding'

export const fixtureAddress = (seed: number): string =>
  new PublicKey(new Uint8Array(32).fill(seed)).toBase58()

export const FIXED_BLOCKHASH = fixtureAddress(200)

type TokenAccountFixture = {
  mint: string
  owner: string
  amount: bigint
  delegate?: string
  delegatedAmount?: bigint
  closeAuthority?: string
}

export const encodeTokenAccount = (fixture: TokenAccountFixture) => {
  const data = new Uint8Array(TokenLayout.accountSize)
  const view = new DataView(data.buffer)
  data.set(new PublicKey(fixture.mint).toBytes(), TokenLayout.mint)
  data.set(new PublicKey(fixture.owner).toBytes(), TokenLayout.owner)
  view.setBigUint64(TokenLayout.amount, fixture.amount, true)
  if (fixture.delegate) {
    view.setUint32(TokenLayout.delegateOption, 1, true)
    data.set(new PublicKey(fixture.delegate).toBytes(), TokenLayout.delegate)
  }
  view.setBigUint64(
    TokenLayout.delegatedAmount,
    fixture.delegatedAmount ?? 0n,
    true
  )
  data[TokenLayout.state] = 1
  if (fixture.closeAuthority) {
    view.setUint32(TokenLayout.closeAuthorityOption, 1, true)
    data.set(
      new PublicKey(fixture.closeAuthority).toBytes(),
      TokenLayout.closeAuthority
    )
  }
  return data
}

export const encodeMint = (decimals: number, extensions?: Uint8Array) => {
  const base = new Uint8Array(TokenLayout.mintMinSize)
  base[TokenLayout.mintDecimals] = decimals
  base[45] = 1
  if (!extensions) {
    return base
  }
  const data = new Uint8Array(TokenLayout.extensionsOffset + extensions.length)
  data.set(base)
  data[TokenLayout.accountTypeOffset] = TokenLayout.mintAccountType
  data.set(extensions, TokenLayout.extensionsOffset)
  return data
}

export const accountInfo = (
  lamports: number,
  data: Uint8Array = new Uint8Array(0),
  owner: PublicKey = TOKEN_PROGRAM_ID
): AccountInfo<Uint8Array> => ({
  executable: false,
  owner,
  lamports,
  data,
})

export const simulatedAccount = (info: AccountInfo<Uint8Array>) => ({
  executable: false,
  owner: info.owner.toBase58(),
  lamports: info.lamports,
  data: [toBase64(info.data), 'base64'],
})

export type MockConnection = {
  [K in keyof Connection]?: ReturnType<typeof vi.fn>
}

export const createMockConnection = (overrides: MockConnection = {}) => {
  const mock: MockConnection = {
    getGenesisHash: vi.fn().mockResolvedValue(SOLANA_GENESIS_HASH),
    ...overrides,
  }
  return { mock, connection: mock as unknown as Connection }
}

export const buildTransaction = (
  payer: string,
  instructions: TransactionInstruction[],
  lookups: AddressLookupTableAccount[] = []
) =>
  new VersionedTransaction(
    new TransactionMessage({
      payerKey: new PublicKey(payer),
      recentBlockhash: FIXED_BLOCKHASH,
      instructions,
    }).compileToV0Message(lookups)
  )

export const encodeTransaction = (transaction: VersionedTransaction) =>
  toBase64(transaction.serialize())
