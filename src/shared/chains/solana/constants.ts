import { PublicKey } from '@solana/web3.js'

export const SYSTEM_PROGRAM_ID = new PublicKey(
  '11111111111111111111111111111111'
)
export const TOKEN_PROGRAM_ID = new PublicKey(
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
)
export const TOKEN_2022_PROGRAM_ID = new PublicKey(
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
)
export const ASSOCIATED_TOKEN_PROGRAM_ID = new PublicKey(
  'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'
)
export const COMPUTE_BUDGET_PROGRAM_ID = new PublicKey(
  'ComputeBudget111111111111111111111111111111'
)
export const MEMO_PROGRAM_ID = new PublicKey(
  'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'
)
export const MEMO_V1_PROGRAM_ID = new PublicKey(
  'Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo'
)
export const COFFER_POOL_PROGRAM_ID = new PublicKey(
  '8iQtGj9mcUfFUGaiCpPy89swC3s8YTC8FhVZWfgeZhwu'
)
export const COFFER_SINGLE_TOKEN_PROGRAM_ID = new PublicKey(
  '7BpdUH1tzTSXLuQNo6YpjJ8Eagw8AkrS6cnkxiJdCFS2'
)

export const KNOWN_PROGRAM_IDS: ReadonlySet<string> = new Set(
  [
    SYSTEM_PROGRAM_ID,
    TOKEN_PROGRAM_ID,
    TOKEN_2022_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID,
    COMPUTE_BUDGET_PROGRAM_ID,
    MEMO_PROGRAM_ID,
    MEMO_V1_PROGRAM_ID,
    COFFER_POOL_PROGRAM_ID,
    COFFER_SINGLE_TOKEN_PROGRAM_ID,
  ].map((programId) => programId.toBase58())
)

export const TOKEN_PROGRAM_IDS: ReadonlySet<string> = new Set([
  TOKEN_PROGRAM_ID.toBase58(),
  TOKEN_2022_PROGRAM_ID.toBase58(),
])

export const TokenLayout = {
  accountSize: 165,
  mint: 0,
  owner: 32,
  amount: 64,
  delegateOption: 72,
  delegate: 76,
  state: 108,
  delegatedAmount: 121,
  closeAuthorityOption: 129,
  closeAuthority: 133,
  accountTypeOffset: 165,
  extensionsOffset: 166,
  mintAccountType: 1,
  tokenAccountType: 2,
  mintDecimals: 44,
  mintIsInitialized: 45,
  mintMinSize: 82,
  transferHookExtension: 14,
} as const

export const SystemInstructionIndex = {
  transfer: 2,
  transferWithSeed: 11,
} as const
export const TokenInstructionIndex = {
  transfer: 3,
  transferChecked: 12,
} as const

export const AssociatedTokenInstruction = {
  create: 0,
  createIdempotent: 1,
} as const

export const Token2022Extension = {
  uninitialized: 0,
  immutableOwner: 7,
  transferHook: 14,
  metadataPointer: 18,
  tokenMetadata: 19,
} as const

export const U64_MAX = 0xffff_ffff_ffff_ffffn
export const SEND_TIMEOUT_MS = 30_000
export const CONFIRM_TIMEOUT_MS = 60_000
export const CONFIRM_INTERVAL_MS = 2_000
export const RpcFailureReason = {
  wrongNetwork: 'wrongNetwork',
  rpcUnavailable: 'rpcUnavailable',
} as const
