import {
  PublicKey,
  VersionedMessage,
  VersionedTransaction,
} from '@solana/web3.js'
import type {
  AccountInfo,
  Connection,
  MessageCompiledInstruction,
} from '@solana/web3.js'

import type { SolanaSendPlan } from '@/shared/lib/walletUi'
import type { RequestSource, SignRequest } from '@/shared/types/review'

import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  AssociatedTokenInstruction,
  SYSTEM_PROGRAM_ID,
  SystemInstructionIndex,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  Token2022Extension,
  TokenInstructionIndex,
  TokenLayout,
} from './constants'
import { fromBase64, toBase64 } from './encoding'

export class PlanMismatchError extends Error {
  override name = 'PlanMismatchError'
  constructor(message = 'Transfer plan does not match its message') {
    super(message)
  }
}

type PlanRecord = { plan: SolanaSendPlan; owner: string }

const RAW_AMOUNT = /^[1-9]\d*$/

const DEFAULT_KEY = SYSTEM_PROGRAM_ID.toBase58()

const ProgramIdDictionary = {
  native: SYSTEM_PROGRAM_ID.toBase58(),
  spl: TOKEN_PROGRAM_ID.toBase58(),
  token2022: TOKEN_2022_PROGRAM_ID.toBase58(),
} as const satisfies Record<SolanaSendPlan['program'], string>

const ExpectedKeyCount = {
  native: 3,
  token: 5,
  tokenWithDestination: 8,
} as const

const ALLOWED_MINT_EXTENSIONS: ReadonlySet<number> = new Set([
  Token2022Extension.metadataPointer,
  Token2022Extension.tokenMetadata,
])

const ALLOWED_ACCOUNT_EXTENSIONS: ReadonlySet<number> = new Set([
  Token2022Extension.immutableOwner,
])

const TokenAccountState = { initialized: 1, frozen: 2 } as const

const planHeights = new WeakMap<SignRequest, number>()
const planRecords = new WeakMap<SignRequest, PlanRecord>()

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

export const associatedTokenAddress = (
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

export const isWalletAddress = (address: string) => {
  try {
    const key = new PublicKey(address)
    return key.toBase58() !== DEFAULT_KEY && PublicKey.isOnCurve(key.toBytes())
  } catch {
    return false
  }
}

const dataView = (data: Uint8Array) =>
  new DataView(data.buffer, data.byteOffset, data.byteLength)

type DecodedInstruction = {
  programId: string
  accounts: string[]
  indexes: number[]
  data: Uint8Array
}

type Message = NonNullable<ReturnType<typeof decodeMessage>>

const decodeInstruction = (
  instruction: MessageCompiledInstruction,
  keys: string[]
): DecodedInstruction => {
  const programId = keys[instruction.programIdIndex]
  ensure(programId !== undefined, 'program')
  const accounts = instruction.accountKeyIndexes.map((index) => keys[index])
  const known = accounts.filter((key): key is string => key !== undefined)
  ensure(known.length === accounts.length, 'accounts')
  return {
    programId,
    accounts: known,
    indexes: instruction.accountKeyIndexes,
    data: instruction.data,
  }
}

const ensureAccess = (
  message: Message,
  instruction: DecodedInstruction,
  position: number,
  access: { signer: boolean; writable: boolean },
  reason: string
) => {
  const index = instruction.indexes[position]
  ensure(index !== undefined, reason)
  ensure(message.isAccountSigner(index) === access.signer, reason)
  ensure(message.isAccountWritable(index) === access.writable, reason)
}

const verifySystemTransfer = (
  plan: SolanaSendPlan,
  owner: string,
  message: Message,
  instruction: DecodedInstruction,
  amount: bigint
) => {
  const { programId, accounts, data } = instruction
  ensure(programId === ProgramIdDictionary.native, 'program')
  ensure(data.length === 12, 'data')
  const view = dataView(data)
  ensure(view.getUint32(0, true) === SystemInstructionIndex.transfer, 'kind')
  ensure(view.getBigUint64(4, true) === amount, 'amount')
  ensure(accounts.length === 2, 'accounts')
  ensure(accounts[0] === owner, 'from')
  ensure(accounts[1] === plan.recipient, 'to')
  ensureAccess(
    message,
    instruction,
    0,
    { signer: true, writable: true },
    'from'
  )
  ensureAccess(message, instruction, 1, { signer: false, writable: true }, 'to')
}

const verifyTokenTransfer = (
  plan: SolanaSendPlan,
  owner: string,
  message: Message,
  instruction: DecodedInstruction,
  amount: bigint
) => {
  const { mint, source, destination, recipient, decimals } = plan
  const { programId, accounts, data } = instruction
  ensure(mint !== null && source !== null && destination !== null, 'plan')
  ensure(programId === ProgramIdDictionary[plan.program], 'program')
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
  ensureAccess(
    message,
    instruction,
    0,
    { signer: false, writable: true },
    'source'
  )
  ensureAccess(
    message,
    instruction,
    1,
    { signer: false, writable: false },
    'mint'
  )
  ensureAccess(
    message,
    instruction,
    2,
    { signer: false, writable: true },
    'destination'
  )
  ensureAccess(
    message,
    instruction,
    3,
    { signer: true, writable: true },
    'authority'
  )
}

const verifyCreateDestination = (
  plan: SolanaSendPlan,
  owner: string,
  message: Message,
  instruction: DecodedInstruction
) => {
  const { programId, accounts, data } = instruction
  ensure(programId === ASSOCIATED_TOKEN_PROGRAM_ID.toBase58(), 'createProgram')
  ensure(
    data.length === 1 &&
      data[0] === AssociatedTokenInstruction.createIdempotent,
    'createKind'
  )
  ensure(
    accounts.length === 6 &&
      accounts[0] === owner &&
      accounts[1] === plan.destination &&
      accounts[2] === plan.recipient &&
      accounts[3] === plan.mint &&
      accounts[4] === ProgramIdDictionary.native &&
      accounts[5] === ProgramIdDictionary[plan.program],
    'createAccounts'
  )
  ensureAccess(
    message,
    instruction,
    0,
    { signer: true, writable: true },
    'payer'
  )
  ensureAccess(
    message,
    instruction,
    1,
    { signer: false, writable: true },
    'createDestination'
  )
}

const expectedKeyCount = (plan: SolanaSendPlan) => {
  if (plan.program === 'native') return ExpectedKeyCount.native
  return plan.createDestination
    ? ExpectedKeyCount.tokenWithDestination
    : ExpectedKeyCount.token
}

const verifyPlanFields = (plan: SolanaSendPlan, owner: string) => {
  ensure(plan.network === 'mainnet', 'network')
  ensure(plan.sender === owner, 'sender')
  ensure(plan.recipient !== owner, 'recipient')
  ensure(isWalletAddress(plan.recipient), 'recipient')
  ensure(RAW_AMOUNT.test(plan.amount), 'amount')
  ensure(RAW_AMOUNT.test(plan.fee), 'fee')
  ensure((plan.program === 'native') === (plan.mint === null), 'program')
  ensure(plan.program !== 'native' || !plan.createDestination, 'create')
  ensure(plan.createDestination || plan.rent === '0', 'rent')
}

export const verifyTransferPlan = (
  plan: SolanaSendPlan,
  owner: string,
  source: RequestSource = { type: 'agent', chatSession: plan.id }
): SignRequest => {
  verifyPlanFields(plan, owner)
  const amount = BigInt(plan.amount)

  const message = decodeMessage(plan.message)
  ensure(message !== null, 'message')
  ensure(message.version === 'legacy', 'version')
  ensure(message.addressTableLookups.length === 0, 'lookups')
  ensure(message.header.numRequiredSignatures === 1, 'signers')
  const keys = message.staticAccountKeys.map((key) => key.toBase58())
  ensure(keys[0] === owner, 'feePayer')
  ensure(new Set(keys).size === keys.length, 'keys')
  ensure(keys.length === expectedKeyCount(plan), 'keys')

  const instructions = message.compiledInstructions.map((instruction) =>
    decodeInstruction(instruction, keys)
  )
  ensure(
    instructions.length === (plan.createDestination ? 2 : 1),
    'instructions'
  )
  const transfer = instructions[instructions.length - 1]
  ensure(transfer !== undefined, 'instructions')
  if (plan.createDestination) {
    const [create] = instructions
    ensure(create !== undefined, 'instructions')
    verifyCreateDestination(plan, owner, message, create)
  }
  const verify =
    plan.program === 'native' ? verifySystemTransfer : verifyTokenTransfer
  verify(plan, owner, message, transfer, amount)

  const request: SignRequest = {
    kind: 'solana.transaction',
    source,
    transaction: toBase64(new VersionedTransaction(message).serialize()),
    submit: true,
  }
  planHeights.set(request, plan.lastValidBlockHeight)
  planRecords.set(request, { plan, owner })
  return request
}

const viewOf = (data: Uint8Array) =>
  new DataView(data.buffer, data.byteOffset, data.byteLength)

const readKey = (data: Uint8Array, offset: number) =>
  new PublicKey(data.subarray(offset, offset + 32)).toBase58()

const extensionTypes = (data: Uint8Array, accountType: number) => {
  if (data.length <= TokenLayout.accountSize) return []
  if (data[TokenLayout.accountTypeOffset] !== accountType) return null
  const view = viewOf(data)
  const types: number[] = []
  let offset: number = TokenLayout.extensionsOffset
  while (offset + 4 <= data.length) {
    const type = view.getUint16(offset, true)
    const length = view.getUint16(offset + 2, true)
    if (type === Token2022Extension.uninitialized) break
    types.push(type)
    offset += 4 + length
  }
  return types
}

const onlyAllowed = (types: number[] | null, allowed: ReadonlySet<number>) =>
  types !== null && types.every((type) => allowed.has(type))

type TokenAccountCheck = {
  info: AccountInfo<Buffer> | null
  programId: string
  mint: string
  owner: string
}

const tokenAccountProblem = (check: TokenAccountCheck) => {
  const { info, programId, mint, owner } = check
  if (!info) return 'planAccountMissing'
  const data = Uint8Array.from(info.data)
  if (info.owner.toBase58() !== programId) return 'planAccountInvalid'
  if (data.length < TokenLayout.accountSize) return 'planAccountInvalid'
  if (
    programId === ProgramIdDictionary.spl &&
    data.length !== TokenLayout.accountSize
  )
    return 'planAccountInvalid'
  if (readKey(data, TokenLayout.mint) !== mint) return 'planAccountInvalid'
  if (readKey(data, TokenLayout.owner) !== owner) return 'planAccountInvalid'
  const state = data[TokenLayout.state]
  if (state === TokenAccountState.frozen) return 'planAccountFrozen'
  if (state !== TokenAccountState.initialized) return 'planAccountInvalid'
  const types = extensionTypes(data, TokenLayout.tokenAccountType)
  if (!onlyAllowed(types, ALLOWED_ACCOUNT_EXTENSIONS))
    return 'planUnsupportedExtension'
  return null
}

const mintProblem = (
  info: AccountInfo<Buffer> | null,
  plan: SolanaSendPlan,
  programId: string
) => {
  if (!info || info.owner.toBase58() !== programId) return 'planMintInvalid'
  const data = Uint8Array.from(info.data)
  if (data.length < TokenLayout.mintMinSize) return 'planMintInvalid'
  if (data[TokenLayout.mintIsInitialized] !== 1) return 'planMintInvalid'
  if (data[TokenLayout.mintDecimals] !== plan.decimals) return 'planMintInvalid'
  if (programId === ProgramIdDictionary.spl) {
    return data.length === TokenLayout.mintMinSize ? null : 'planMintInvalid'
  }
  const types = extensionTypes(data, TokenLayout.mintAccountType)
  return onlyAllowed(types, ALLOWED_MINT_EXTENSIONS)
    ? null
    : 'planUnsupportedExtension'
}

const tokenPlanProblem = async (
  plan: SolanaSendPlan,
  owner: string,
  connection: Connection
) => {
  const { mint, source, destination, recipient } = plan
  if (mint === null || source === null || destination === null)
    return 'planAccountInvalid'
  const programId = ProgramIdDictionary[plan.program]
  const [mintInfo, sourceInfo, destinationInfo] =
    await connection.getMultipleAccountsInfo(
      [mint, source, destination].map((key) => new PublicKey(key)),
      'confirmed'
    )
  const mintIssue = mintProblem(mintInfo ?? null, plan, programId)
  if (mintIssue) return mintIssue
  const sourceIssue = tokenAccountProblem({
    info: sourceInfo ?? null,
    programId,
    mint,
    owner,
  })
  if (sourceIssue) return sourceIssue
  const sourceAmount = viewOf(
    Uint8Array.from(sourceInfo?.data ?? [])
  ).getBigUint64(TokenLayout.amount, true)
  if (sourceAmount < BigInt(plan.amount)) return 'planBalanceTooLow'
  if (!destinationInfo && plan.createDestination) return null
  return tokenAccountProblem({
    info: destinationInfo ?? null,
    programId,
    mint,
    owner: recipient,
  })
}

const nativePlanProblem = async (
  plan: SolanaSendPlan,
  connection: Connection
) => {
  const [recipientInfo] = await connection.getMultipleAccountsInfo(
    [new PublicKey(plan.recipient)],
    'confirmed'
  )
  if (recipientInfo && recipientInfo.lamports > 0) return null
  const rent = await connection.getMinimumBalanceForRentExemption(
    0,
    'confirmed'
  )
  return BigInt(plan.amount) < BigInt(rent) ? 'planRentTooLow' : null
}

export const checkTransferPlanAccounts = async (
  request: SignRequest,
  connection: Connection
): Promise<string | null> => {
  const record = planRecords.get(request)
  if (!record) return null
  const { plan, owner } = record
  if (!isWalletAddress(plan.recipient)) return 'planRecipientInvalid'
  return plan.program === 'native'
    ? nativePlanProblem(plan, connection)
    : tokenPlanProblem(plan, owner, connection)
}
