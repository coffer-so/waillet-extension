import { PublicKey, VersionedTransaction } from '@solana/web3.js'
import type { Connection, VersionedMessage } from '@solana/web3.js'

import { ChainDictionary } from '@/shared/config/chains'
import type { TokenBalance, TokenRef } from '@/shared/types/chain'
import type { Effect, WarningCode } from '@/shared/types/review'

import {
  KNOWN_PROGRAM_IDS,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_IDS,
  TokenLayout,
  U64_MAX,
} from './constants'
import { fromBase64 } from './encoding'
import { assertMainnet, getConnection } from './rpc'
import { simulateSolanaTransaction } from './simulation'
import { describeMint } from './tokenRef'
import type {
  AccountChange,
  AccountSnapshot,
  SolanaTransactionReview,
  TokenAccountState,
} from './types'

type MintInfo = { token: TokenRef; transferHook: boolean }

const viewOf = (data: Uint8Array) =>
  new DataView(data.buffer, data.byteOffset, data.byteLength)

const readKey = (data: Uint8Array, offset: number) =>
  new PublicKey(data.subarray(offset, offset + 32)).toBase58()

const isTokenAccountData = (snapshot: AccountSnapshot) => {
  const { owner, data } = snapshot
  if (!TOKEN_PROGRAM_IDS.has(owner) || data.length < TokenLayout.accountSize) {
    return false
  }
  if (data.length === TokenLayout.accountSize) {
    return true
  }
  return (
    owner === TOKEN_2022_PROGRAM_ID.toBase58() &&
    data[TokenLayout.accountTypeOffset] === TokenLayout.tokenAccountType
  )
}

const decodeTokenAccount = (
  snapshot: AccountSnapshot | null
): TokenAccountState | null => {
  if (!snapshot || !isTokenAccountData(snapshot)) {
    return null
  }
  const { data } = snapshot
  const state = data[TokenLayout.state]
  if (state !== 1 && state !== 2) {
    return null
  }
  const view = viewOf(data)
  const hasDelegate = view.getUint32(TokenLayout.delegateOption, true) === 1
  return {
    mint: readKey(data, TokenLayout.mint),
    owner: readKey(data, TokenLayout.owner),
    amount: view.getBigUint64(TokenLayout.amount, true),
    delegate: hasDelegate ? readKey(data, TokenLayout.delegate) : null,
    delegatedAmount: hasDelegate
      ? view.getBigUint64(TokenLayout.delegatedAmount, true)
      : 0n,
  }
}

const hasTransferHook = (data: Uint8Array) => {
  if (
    data.length <= TokenLayout.extensionsOffset ||
    data[TokenLayout.accountTypeOffset] !== TokenLayout.mintAccountType
  ) {
    return false
  }
  const view = viewOf(data)
  let offset: number = TokenLayout.extensionsOffset
  while (offset + 4 <= data.length) {
    const type = view.getUint16(offset, true)
    const length = view.getUint16(offset + 2, true)
    if (type === 0) {
      return false
    }
    if (type === TokenLayout.transferHookExtension && length >= 64) {
      return data.subarray(offset + 36, offset + 68).some((byte) => byte !== 0)
    }
    offset += 4 + length
  }
  return false
}

const readMints = async (
  connection: Connection,
  mints: string[]
): Promise<Map<string, MintInfo> | null> => {
  if (mints.length === 0) {
    return new Map()
  }
  const infos = await connection.getMultipleAccountsInfo(
    mints.map((mint) => new PublicKey(mint)),
    'confirmed'
  )
  const result = new Map<string, MintInfo>()
  for (const [index, mint] of mints.entries()) {
    const info = infos[index]
    const owner = info?.owner.toBase58()
    if (
      !info ||
      !owner ||
      !TOKEN_PROGRAM_IDS.has(owner) ||
      info.data.length < TokenLayout.mintMinSize
    ) {
      return null
    }
    const decimals = info.data[TokenLayout.mintDecimals] ?? 0
    result.set(mint, {
      token: describeMint(mint, decimals),
      transferHook:
        owner === TOKEN_2022_PROGRAM_ID.toBase58() &&
        hasTransferHook(Uint8Array.from(info.data)),
    })
  }
  return result
}

const hasUnknownProgram = (message: VersionedMessage) =>
  message.compiledInstructions.some((instruction) => {
    const programId = message.staticAccountKeys[instruction.programIdIndex]
    return !programId || !KNOWN_PROGRAM_IDS.has(programId.toBase58())
  })

const readFee = async (connection: Connection, message: VersionedMessage) => {
  const { value } = await connection.getFeeForMessage(message, 'confirmed')
  return value === null ? null : BigInt(value)
}

type TokenChange = {
  mint: string
  pre: TokenAccountState | null
  post: TokenAccountState | null
}

const ownedTokenChanges = (changes: AccountChange[], owner: string) =>
  changes.flatMap((change): TokenChange[] => {
    const pre = decodeTokenAccount(change.pre)
    const post = decodeTokenAccount(change.post)
    const mint = post?.mint ?? pre?.mint
    if (!mint || (pre?.owner !== owner && post?.owner !== owner)) {
      return []
    }
    return [{ mint, pre, post }]
  })

const solDelta = (changes: AccountChange[], owner: string) => {
  const change = changes.find((entry) => entry.address === owner)
  return (change?.post?.lamports ?? 0n) - (change?.pre?.lamports ?? 0n)
}

const isNewApproval = (change: TokenChange) => {
  const { pre, post } = change
  if (!post?.delegate || post.delegatedAmount === 0n) {
    return false
  }
  return (
    pre?.delegate !== post.delegate ||
    post.delegatedAmount > pre.delegatedAmount
  )
}

export const reviewSolanaTransaction = async (
  base64: string,
  owner: string,
  connection: Connection = getConnection()
): Promise<SolanaTransactionReview> => {
  await assertMainnet(connection)
  const transaction = VersionedTransaction.deserialize(fromBase64(base64))
  const { message } = transaction
  const blockhash = message.recentBlockhash
  const warnings: WarningCode[] = hasUnknownProgram(message)
    ? ['unknownProgram']
    : []
  const ownerPaysFee = message.staticAccountKeys[0]?.toBase58() === owner
  const [simulation, feeLamports] = await Promise.all([
    simulateSolanaTransaction(connection, transaction, owner),
    readFee(connection, message),
  ])
  const ownerFee = ownerPaysFee ? feeLamports : null
  const fee: TokenBalance | null =
    ownerFee === null
      ? null
      : { ...ChainDictionary.solana.nativeToken, raw: ownerFee }
  const base = { effects: [], fee, blockhash, undeterminedReason: null }

  if (simulation.status === 'undetermined') {
    return {
      ...base,
      status: 'undetermined',
      warnings,
      undeterminedReason: simulation.reason,
    }
  }
  if (simulation.status === 'wouldFail') {
    return {
      ...base,
      status: 'wouldFail',
      warnings: [...warnings, 'wouldFail'],
    }
  }

  const tokenChanges = ownedTokenChanges(simulation.changes, owner)
  const mints = await readMints(connection, [
    ...new Set(tokenChanges.map((change) => change.mint)),
  ])
  if (!mints) {
    return {
      ...base,
      status: 'undetermined',
      warnings,
      undeterminedReason: 'mintUnavailable',
    }
  }

  const effects: Effect[] = []
  const lamports = solDelta(simulation.changes, owner) + (ownerFee ?? 0n)
  if (lamports !== 0n) {
    effects.push({
      type: 'balance',
      token: ChainDictionary.solana.nativeToken,
      delta: lamports,
    })
  }

  const tokenDeltas = new Map<string, bigint>()
  for (const change of tokenChanges) {
    const delta = (change.post?.amount ?? 0n) - (change.pre?.amount ?? 0n)
    tokenDeltas.set(change.mint, (tokenDeltas.get(change.mint) ?? 0n) + delta)
  }
  for (const [mint, delta] of tokenDeltas) {
    const info = mints.get(mint)
    if (info && delta !== 0n) {
      effects.push({ type: 'balance', token: info.token, delta })
    }
  }

  for (const change of tokenChanges.filter(isNewApproval)) {
    const info = mints.get(change.mint)
    const post = change.post
    if (!info || !post?.delegate) {
      continue
    }
    const unlimited = post.delegatedAmount === U64_MAX
    effects.push({
      type: 'approval',
      token: info.token,
      spender: post.delegate,
      amount: unlimited ? 'unlimited' : post.delegatedAmount,
    })
    if (unlimited && !warnings.includes('unlimitedApproval')) {
      warnings.push('unlimitedApproval')
    }
  }

  const touchedHook = tokenChanges.some(
    (change) => mints.get(change.mint)?.transferHook
  )
  if (touchedHook) {
    warnings.push('transferHook')
  }

  return { ...base, status: 'ok', effects, warnings }
}
