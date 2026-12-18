import { PublicKey, VersionedTransaction } from '@solana/web3.js'
import type { Connection, VersionedMessage } from '@solana/web3.js'

import { ChainDictionary } from '@/shared/config/chains'
import type { TokenBalance, TokenRef } from '@/shared/types/chain'
import type { Effect, WarningCode } from '@/shared/types/review'

import {
  KNOWN_PROGRAM_IDS,
  SYSTEM_PROGRAM_ID,
  SystemInstructionIndex,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_IDS,
  TokenInstructionIndex,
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
  const hasCloseAuthority =
    view.getUint32(TokenLayout.closeAuthorityOption, true) === 1
  return {
    mint: readKey(data, TokenLayout.mint),
    owner: readKey(data, TokenLayout.owner),
    amount: view.getBigUint64(TokenLayout.amount, true),
    delegate: hasDelegate ? readKey(data, TokenLayout.delegate) : null,
    delegatedAmount: hasDelegate
      ? view.getBigUint64(TokenLayout.delegatedAmount, true)
      : 0n,
    closeAuthority: hasCloseAuthority
      ? readKey(data, TokenLayout.closeAuthority)
      : null,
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
  mints: string[],
  newLp?: AccountChange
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
    // The pinned Coffer factory can initialize and seed its LP mint in
    // one transaction. Only that specific mint may lack on-chain data.
    if (info === null && newLp?.address === mint && newLp.pre === null) {
      const post = newLp.post
      if (
        !post ||
        post.owner !== TOKEN_2022_PROGRAM_ID.toBase58() ||
        post.data.length < TokenLayout.extensionsOffset ||
        post.data[TokenLayout.accountTypeOffset] !==
          TokenLayout.mintAccountType ||
        post.data[TokenLayout.mintIsInitialized] !== 1 ||
        post.data[TokenLayout.mintDecimals] !== 9
      )
        return null
      result.set(mint, {
        token: describeMint(mint, 9),
        transferHook: hasTransferHook(post.data),
      })
      continue
    }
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

// Keep warnings for dApps. The additional programs are recognized only
// on the locally composed, typed wallet path.
const BUILDER_PROGRAMS = new Set([
  'KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD',
  'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4',
])

const hasUnknownProgram = (message: VersionedMessage, local: boolean) =>
  message.compiledInstructions.some((instruction) => {
    const programId = message.staticAccountKeys[instruction.programIdIndex]
    return (
      !programId ||
      !(
        KNOWN_PROGRAM_IDS.has(programId.toBase58()) ||
        (local && BUILDER_PROGRAMS.has(programId.toBase58()))
      )
    )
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

const tokenOwnershipChanged = (change: TokenChange, owner: string) => {
  const { pre, post } = change
  if (!post) {
    return false
  }
  if (pre?.owner === owner && post.owner !== owner) {
    return true
  }
  return (
    post.closeAuthority !== null &&
    post.closeAuthority !== owner &&
    post.closeAuthority !== (pre?.closeAuthority ?? null)
  )
}

const walletOwnershipChanged = (changes: AccountChange[], owner: string) => {
  const change = changes.find((entry) => entry.address === owner)
  const before = change?.pre?.owner ?? SYSTEM_PROGRAM_ID.toBase58()
  const after = change?.post?.owner ?? before
  const allocated =
    (change?.post?.data.length ?? 0) > (change?.pre?.data.length ?? 0)
  return before !== after || allocated
}

const destinationPosition = (programId: string, data: Uint8Array) => {
  if (programId === SYSTEM_PROGRAM_ID.toBase58() && data.length >= 4) {
    const index = viewOf(data).getUint32(0, true)
    if (index === SystemInstructionIndex.transfer) {
      return 1
    }
    return index === SystemInstructionIndex.transferWithSeed ? 2 : null
  }
  if (!TOKEN_PROGRAM_IDS.has(programId)) {
    return null
  }
  if (data[0] === TokenInstructionIndex.transfer) {
    return 1
  }
  return data[0] === TokenInstructionIndex.transferChecked ? 2 : null
}

const recipientOf = (destination: string, changes: AccountChange[]) => {
  const change = changes.find((entry) => entry.address === destination)
  const account =
    decodeTokenAccount(change?.post ?? null) ??
    decodeTokenAccount(change?.pre ?? null)
  return account?.owner ?? destination
}

const recipientsOf = (
  message: VersionedMessage,
  keys: string[],
  changes: AccountChange[],
  owner: string
) => {
  const recipients: string[] = []
  for (const instruction of message.compiledInstructions) {
    const programId = keys[instruction.programIdIndex]
    const position =
      programId === undefined
        ? null
        : destinationPosition(programId, instruction.data)
    const keyIndex =
      position === null ? undefined : instruction.accountKeyIndexes[position]
    const destination = keyIndex === undefined ? undefined : keys[keyIndex]
    if (destination === undefined) {
      continue
    }
    const recipient = recipientOf(destination, changes)
    if (recipient !== owner && !recipients.includes(recipient)) {
      recipients.push(recipient)
    }
  }
  return recipients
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
  connection: Connection = getConnection(),
  local = false,
  createdLpMint?: string
): Promise<SolanaTransactionReview> => {
  await assertMainnet(connection)
  const transaction = VersionedTransaction.deserialize(fromBase64(base64))
  const { message } = transaction
  const blockhash = message.recentBlockhash
  const warnings: WarningCode[] = hasUnknownProgram(message, local)
    ? ['unknownProgram']
    : []
  const refuse = (reason: string): SolanaTransactionReview => ({
    status: 'wouldFail',
    effects: [],
    warnings,
    fee: null,
    counterparty: null,
    undeterminedReason: reason,
    blockhash,
  })

  if (message.staticAccountKeys[0]?.toBase58() !== owner) {
    return refuse('feePayerNotWallet')
  }
  const { value: blockhashValid } = await connection.isBlockhashValid(
    blockhash,
    { commitment: 'confirmed' }
  )
  if (!blockhashValid) {
    return refuse('blockhashExpired')
  }

  const [simulation, feeLamports] = await Promise.all([
    simulateSolanaTransaction(connection, transaction, owner),
    readFee(connection, message),
  ])
  const fee: TokenBalance | null =
    feeLamports === null
      ? null
      : { ...ChainDictionary.solana.nativeToken, raw: feeLamports }
  const base = {
    effects: [],
    fee,
    blockhash,
    counterparty: null,
    undeterminedReason: null,
  }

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
  if (
    walletOwnershipChanged(simulation.changes, owner) ||
    tokenChanges.some((change) => tokenOwnershipChanged(change, owner))
  ) {
    return {
      ...base,
      status: 'wouldFail',
      warnings,
      undeterminedReason: 'ownershipChange',
    }
  }
  const mints = await readMints(
    connection,
    [...new Set(tokenChanges.map((change) => change.mint))],
    local && createdLpMint
      ? simulation.changes.find((change) => change.address === createdLpMint)
      : undefined
  )
  if (!mints) {
    return {
      ...base,
      status: 'undetermined',
      warnings,
      undeterminedReason: 'mintUnavailable',
    }
  }

  const effects: Effect[] = []
  const lamports = solDelta(simulation.changes, owner) + (feeLamports ?? 0n)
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

  const recipients = recipientsOf(
    message,
    simulation.keys,
    simulation.changes,
    owner
  )
  const multiple = recipients.length > 1
  return {
    ...base,
    status: multiple ? 'undetermined' : 'ok',
    effects,
    warnings,
    counterparty: recipients[0] ?? null,
    undeterminedReason: multiple ? 'multipleRecipients' : null,
  }
}
