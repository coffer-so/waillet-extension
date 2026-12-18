import { ed25519 } from '@noble/curves/ed25519.js'
import {
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'

import { SolanaMints } from '@/shared/constants/tokens'
import type { TransferPlan } from '@/shared/types/agent'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  COMPUTE_BUDGET_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
} from './constants'
import { fromBase64, toBase64 } from './encoding'
import { FIXED_BLOCKHASH, fixtureAddress } from './testFixtures'
import {
  getPlanLastValidBlockHeight,
  PlanMismatchError,
  verifyTransferPlan,
} from './transferPlan'

const owner: string = TEST_ADDRESSES.solana
const recipient = new PublicKey(
  ed25519.getPublicKey(new Uint8Array(32).fill(41))
).toBase58()
const mint = SolanaMints.USDC

const ata = (wallet: string) =>
  PublicKey.findProgramAddressSync(
    [
      new PublicKey(wallet).toBuffer(),
      TOKEN_PROGRAM_ID.toBuffer(),
      new PublicKey(mint).toBuffer(),
    ],
    ASSOCIATED_TOKEN_PROGRAM_ID
  )[0].toBase58()

const encodeMessage = (
  instructions: TransactionInstruction[],
  payer: string = owner
) =>
  toBase64(
    new TransactionMessage({
      payerKey: new PublicKey(payer),
      recentBlockhash: FIXED_BLOCKHASH,
      instructions,
    })
      .compileToLegacyMessage()
      .serialize()
  )

const systemTransfer = (lamports: number, from = owner, to = recipient) =>
  SystemProgram.transfer({
    fromPubkey: new PublicKey(from),
    toPubkey: new PublicKey(to),
    lamports,
  })

const transferChecked = (amount: bigint, destination: string, decimals = 6) => {
  const data = Buffer.alloc(10)
  data[0] = 12
  data.writeBigUInt64LE(amount, 1)
  data[9] = decimals
  return new TransactionInstruction({
    programId: TOKEN_PROGRAM_ID,
    keys: [
      { pubkey: new PublicKey(ata(owner)), isSigner: false, isWritable: true },
      { pubkey: new PublicKey(mint), isSigner: false, isWritable: false },
      {
        pubkey: new PublicKey(destination),
        isSigner: false,
        isWritable: true,
      },
      { pubkey: new PublicKey(owner), isSigner: true, isWritable: false },
    ],
    data,
  })
}

const solPlan = (overrides: Partial<TransferPlan> = {}): TransferPlan => ({
  id: '7df217dc-d131-4f34-8148-6abc3ae50000',
  network: 'mainnet',
  sender: owner,
  recipient,
  amount: '100000000',
  decimals: 9,
  mint: null,
  source: null,
  destination: null,
  fee: '5000',
  program: 'native',
  createDestination: false,
  rent: '0',
  message: encodeMessage([systemTransfer(100_000_000)]),
  lastValidBlockHeight: 300_000_150,
  ...overrides,
})

const splPlan = (overrides: Partial<TransferPlan> = {}): TransferPlan => ({
  id: '7df217dc-d131-4f34-8148-6abc3ae50001',
  network: 'mainnet',
  sender: owner,
  recipient,
  amount: '2500000',
  decimals: 6,
  mint,
  source: ata(owner),
  destination: ata(recipient),
  fee: '5000',
  program: 'spl',
  createDestination: false,
  rent: '0',
  message: encodeMessage([transferChecked(2_500_000n, ata(recipient))]),
  lastValidBlockHeight: 300_000_150,
  ...overrides,
})

describe('verifyTransferPlan', () => {
  it('turns a single System transfer into a submit request', () => {
    const plan = solPlan()

    const request = verifyTransferPlan(plan, owner)

    expect(request).toEqual({
      kind: 'solana.transaction',
      source: { type: 'agent', chatSession: plan.id },
      transaction: expect.any(String),
      submit: true,
    })
    if (request.kind !== 'solana.transaction') {
      return
    }
    const transaction = VersionedTransaction.deserialize(
      fromBase64(request.transaction)
    )
    expect(toBase64(transaction.message.serialize())).toBe(plan.message)
    expect(transaction.signatures).toHaveLength(1)
    expect(transaction.signatures[0]?.every((byte) => byte === 0)).toBe(true)
    expect(getPlanLastValidBlockHeight(request)).toBe(300_000_150)
  })

  it('uses the given request source', () => {
    const source = { type: 'agent', chatSession: 'chat-9' } as const

    expect(verifyTransferPlan(solPlan(), owner, source).source).toBe(source)
  })

  it('accepts a TransferChecked to the planned destination', () => {
    const request = verifyTransferPlan(splPlan(), owner)

    expect(request.kind).toBe('solana.transaction')
  })

  it('rejects an extra instruction', () => {
    const plan = solPlan({
      message: encodeMessage([
        new TransactionInstruction({
          programId: COMPUTE_BUDGET_PROGRAM_ID,
          keys: [],
          data: Buffer.from([2, 0, 0, 0, 0]),
        }),
        systemTransfer(100_000_000),
      ]),
    })

    expect(() => verifyTransferPlan(plan, owner)).toThrow(PlanMismatchError)
  })

  it('rejects another fee payer', () => {
    const payer = fixtureAddress(42)
    const plan = solPlan({
      message: encodeMessage([systemTransfer(100_000_000)], payer),
    })

    expect(() => verifyTransferPlan(plan, owner)).toThrow(PlanMismatchError)
  })

  it('rejects an amount that differs from the plan', () => {
    const plan = solPlan({ amount: '10000000' })

    expect(() => verifyTransferPlan(plan, owner)).toThrow(PlanMismatchError)
  })

  it('rejects a System transfer to someone other than the recipient', () => {
    const plan = solPlan({
      message: encodeMessage([
        systemTransfer(100_000_000, owner, fixtureAddress(43)),
      ]),
    })

    expect(() => verifyTransferPlan(plan, owner)).toThrow(PlanMismatchError)
  })

  it('rejects a TransferChecked to an account other than destination', () => {
    const plan = splPlan({
      message: encodeMessage([transferChecked(2_500_000n, fixtureAddress(44))]),
    })

    expect(() => verifyTransferPlan(plan, owner)).toThrow(PlanMismatchError)
  })

  it('rejects a destination that is not the recipient token account', () => {
    const attacker = fixtureAddress(45)
    const plan = splPlan({
      destination: attacker,
      message: encodeMessage([transferChecked(2_500_000n, attacker)]),
    })

    expect(() => verifyTransferPlan(plan, owner)).toThrow(PlanMismatchError)
  })

  it('rejects decimals that differ from the plan', () => {
    const plan = splPlan({
      message: encodeMessage([transferChecked(2_500_000n, ata(recipient), 9)]),
    })

    expect(() => verifyTransferPlan(plan, owner)).toThrow(PlanMismatchError)
  })

  it('rejects a plan for another sender or a malformed message', () => {
    expect(() =>
      verifyTransferPlan(solPlan({ sender: fixtureAddress(46) }), owner)
    ).toThrow(PlanMismatchError)
    expect(() =>
      verifyTransferPlan(solPlan({ message: 'AQID' }), owner)
    ).toThrow(PlanMismatchError)
    expect(() => verifyTransferPlan(solPlan({ amount: '1e8' }), owner)).toThrow(
      PlanMismatchError
    )
  })
})
