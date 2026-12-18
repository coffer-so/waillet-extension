import {
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'

import type { TokenRef } from '@/shared/types/chain'
import type { SignRequest } from '@/shared/types/review'

import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  SYSTEM_PROGRAM_ID,
  TOKEN_PROGRAM_IDS,
  TokenInstructionIndex,
  U64_MAX,
} from './constants'
import { toBase64 } from './encoding'
import { getConnection } from './rpc'

export type SolanaTransferInput = {
  owner: string
  recipient: string
  token: TokenRef
  amount: bigint
}

const CREATE_IDEMPOTENT = 1

export class InvalidRecipientError extends Error {
  override name = 'InvalidRecipientError'
  constructor() {
    super('Invalid Solana recipient')
  }
}

export const isSolanaAddress = (value: string) => {
  try {
    return new PublicKey(value).toBase58() === value
  } catch {
    return false
  }
}

export const findAssociatedTokenAddress = (
  wallet: PublicKey,
  mint: PublicKey,
  tokenProgram: PublicKey
) =>
  PublicKey.findProgramAddressSync(
    [wallet.toBuffer(), tokenProgram.toBuffer(), mint.toBuffer()],
    ASSOCIATED_TOKEN_PROGRAM_ID
  )[0]

const createAtaIdempotentInstruction = (
  payer: PublicKey,
  ata: PublicKey,
  wallet: PublicKey,
  mint: PublicKey,
  tokenProgram: PublicKey
) =>
  new TransactionInstruction({
    programId: ASSOCIATED_TOKEN_PROGRAM_ID,
    keys: [
      { pubkey: payer, isSigner: true, isWritable: true },
      { pubkey: ata, isSigner: false, isWritable: true },
      { pubkey: wallet, isSigner: false, isWritable: false },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: tokenProgram, isSigner: false, isWritable: false },
    ],
    data: Buffer.from([CREATE_IDEMPOTENT]),
  })

const transferCheckedInstruction = (
  source: PublicKey,
  mint: PublicKey,
  destination: PublicKey,
  owner: PublicKey,
  amount: bigint,
  decimals: number,
  tokenProgram: PublicKey
) => {
  const data = Buffer.alloc(10)
  data.writeUInt8(TokenInstructionIndex.transferChecked, 0)
  data.writeBigUInt64LE(amount, 1)
  data.writeUInt8(decimals, 9)
  return new TransactionInstruction({
    programId: tokenProgram,
    keys: [
      { pubkey: source, isSigner: false, isWritable: true },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: destination, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: true, isWritable: false },
    ],
    data,
  })
}

export const buildTransferInstructions = (
  input: SolanaTransferInput,
  tokenProgram: PublicKey | null
): TransactionInstruction[] => {
  const { owner, recipient, token, amount } = input
  if (amount <= 0n || amount > U64_MAX) throw new Error('Invalid amount')
  if (!isSolanaAddress(recipient)) throw new InvalidRecipientError()
  const from = new PublicKey(owner)
  const to = new PublicKey(recipient)
  if (token.id === 'native') {
    return [
      SystemProgram.transfer({
        fromPubkey: from,
        toPubkey: to,
        lamports: amount,
      }),
    ]
  }
  if (!tokenProgram || !TOKEN_PROGRAM_IDS.has(tokenProgram.toBase58()))
    throw new Error('Unsupported token program')
  const mint = new PublicKey(token.id)
  const source = findAssociatedTokenAddress(from, mint, tokenProgram)
  const destination = findAssociatedTokenAddress(to, mint, tokenProgram)
  return [
    createAtaIdempotentInstruction(from, destination, to, mint, tokenProgram),
    transferCheckedInstruction(
      source,
      mint,
      destination,
      from,
      amount,
      token.decimals,
      tokenProgram
    ),
  ]
}

const readTokenProgram = async (token: TokenRef) => {
  if (token.id === 'native') return null
  const account = await getConnection().getAccountInfo(new PublicKey(token.id))
  if (!account) throw new Error('Mint not found')
  return account.owner
}

export const buildSolanaTransfer = async (
  input: SolanaTransferInput
): Promise<SignRequest> => {
  const tokenProgram = await readTokenProgram(input.token)
  const instructions = buildTransferInstructions(input, tokenProgram)
  const { blockhash } = await getConnection().getLatestBlockhash('confirmed')
  const message = new TransactionMessage({
    payerKey: new PublicKey(input.owner),
    recentBlockhash: blockhash,
    instructions,
  }).compileToV0Message()
  return {
    kind: 'solana.transaction',
    source: { type: 'agent', chatSession: '' },
    transaction: toBase64(new VersionedTransaction(message).serialize()),
    submit: true,
  }
}
