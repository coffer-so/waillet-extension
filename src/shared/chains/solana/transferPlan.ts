import {
  PublicKey,
  VersionedMessage,
  VersionedTransaction,
} from '@solana/web3.js'
import type { MessageCompiledInstruction } from '@solana/web3.js'

import type { TransferPlan } from '@/shared/types/agent'
import type { RequestSource, SignRequest } from '@/shared/types/review'

import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  SYSTEM_PROGRAM_ID,
  SystemInstructionIndex,
  TOKEN_PROGRAM_IDS,
  TokenInstructionIndex,
} from './constants'
import { fromBase64, toBase64 } from './encoding'

export class PlanMismatchError extends Error {
  override name = 'PlanMismatchError'
  constructor(message = 'Transfer plan does not match its message') {
    super(message)
  }
}

const RAW_AMOUNT = /^[1-9]\d*$/

const planHeights = new WeakMap<SignRequest, number>()

export const getPlanLastValidBlockHeight = (request: SignRequest) =>
  planHeights.get(request) ?? null

const ensure: (condition: boolean, reason: string) => asserts condition = (
  condition,
  reason
) => {
  if (!condition) {
    throw new PlanMismatchError(reason)
  }
}

const decodeMessage = (base64: string) => {
  try {
    const bytes = fromBase64(base64)
    const message = VersionedMessage.deserialize(bytes)
    const encoded = message.serialize()
    if (
      encoded.length !== bytes.length ||
      encoded.some((byte, index) => byte !== bytes[index])
    ) {
      return null
    }
    return message
  } catch {
    return null
  }
}

const associatedTokenAddress = (
  wallet: string,
  mint: string,
  programId: string
) =>
  PublicKey.findProgramAddressSync(
    [
      new PublicKey(wallet).toBuffer(),
      new PublicKey(programId).toBuffer(),
      new PublicKey(mint).toBuffer(),
    ],
    ASSOCIATED_TOKEN_PROGRAM_ID
  )[0].toBase58()

const dataView = (data: Uint8Array) =>
  new DataView(data.buffer, data.byteOffset, data.byteLength)

const verifySystemTransfer = (
  plan: TransferPlan,
  owner: string,
  programId: string,
  accounts: string[],
  data: Uint8Array,
  amount: bigint
) => {
  ensure(programId === SYSTEM_PROGRAM_ID.toBase58(), 'program')
  ensure(data.length === 12, 'data')
  const view = dataView(data)
  ensure(view.getUint32(0, true) === SystemInstructionIndex.transfer, 'kind')
  ensure(view.getBigUint64(4, true) === amount, 'amount')
  ensure(accounts.length === 2, 'accounts')
  ensure(accounts[0] === owner, 'from')
  ensure(accounts[1] === plan.recipient, 'to')
}

const verifyTokenTransfer = (
  plan: TransferPlan,
  owner: string,
  programId: string,
  accounts: string[],
  data: Uint8Array,
  amount: bigint
) => {
  const { mint, source, destination, recipient, decimals } = plan
  ensure(mint !== null && source !== null && destination !== null, 'plan')
  ensure(TOKEN_PROGRAM_IDS.has(programId), 'program')
  ensure(data.length === 10, 'data')
  ensure(data[0] === TokenInstructionIndex.transferChecked, 'kind')
  ensure(dataView(data).getBigUint64(1, true) === amount, 'amount')
  ensure(data[9] === decimals, 'decimals')
  ensure(accounts.length === 4, 'accounts')
  const [from, mintAccount, to, authority] = accounts
  ensure(from === source, 'source')
  ensure(mintAccount === mint, 'mint')
  ensure(to === destination, 'destination')
  ensure(authority === owner, 'authority')
  ensure(source === associatedTokenAddress(owner, mint, programId), 'source')
  ensure(
    destination === associatedTokenAddress(recipient, mint, programId),
    'destination'
  )
}

const instructionAccounts = (
  instruction: MessageCompiledInstruction,
  keys: string[]
) => {
  const accounts = instruction.accountKeyIndexes.map((index) => keys[index])
  const known = accounts.filter((key): key is string => key !== undefined)
  ensure(known.length === accounts.length, 'accounts')
  return known
}

export const verifyTransferPlan = (
  plan: TransferPlan,
  owner: string,
  source: RequestSource = { type: 'agent', chatSession: plan.id }
): SignRequest => {
  ensure(plan.network === 'mainnet', 'network')
  ensure(plan.sender === owner, 'sender')
  ensure(plan.recipient !== owner, 'recipient')
  ensure(RAW_AMOUNT.test(plan.amount), 'amount')
  const amount = BigInt(plan.amount)

  const message = decodeMessage(plan.message)
  ensure(message !== null, 'message')
  ensure(message.addressTableLookups.length === 0, 'lookups')
  ensure(message.header.numRequiredSignatures === 1, 'signers')
  const keys = message.staticAccountKeys.map((key) => key.toBase58())
  ensure(keys[0] === owner, 'feePayer')
  ensure(message.compiledInstructions.length === 1, 'instructions')

  const [instruction] = message.compiledInstructions
  ensure(instruction !== undefined, 'instructions')
  const programId = keys[instruction.programIdIndex]
  ensure(programId !== undefined, 'program')
  const accounts = instructionAccounts(instruction, keys)
  const verify = plan.mint === null ? verifySystemTransfer : verifyTokenTransfer
  verify(plan, owner, programId, accounts, instruction.data, amount)

  const request: SignRequest = {
    kind: 'solana.transaction',
    source,
    transaction: toBase64(new VersionedTransaction(message).serialize()),
    submit: true,
  }
  planHeights.set(request, plan.lastValidBlockHeight)
  return request
}
