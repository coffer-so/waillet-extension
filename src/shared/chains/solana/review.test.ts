import {
  AddressLookupTableAccount,
  PublicKey,
  SystemProgram,
  TransactionInstruction,
} from '@solana/web3.js'
import type { AccountInfo } from '@solana/web3.js'

import { SolanaMints } from '@/shared/constants/tokens'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import {
  COFFER_POOL_PROGRAM_ID,
  SYSTEM_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  TokenLayout,
  U64_MAX,
} from './constants'
import { reviewSolanaTransaction } from './review'
import {
  accountInfo,
  buildTransaction,
  createMockConnection,
  encodeMint,
  encodeTokenAccount,
  encodeTransaction,
  FIXED_BLOCKHASH,
  fixtureAddress,
  simulatedAccount,
} from './testFixtures'

const owner = TEST_ADDRESSES.solana
const recipient = fixtureAddress(11)
const ownerUsdc = fixtureAddress(12)
const spender = fixtureAddress(13)
const hookMint = fixtureAddress(14)
const ownerHookAccount = fixtureAddress(15)
const unknownProgram = fixtureAddress(16)
const FEE = 5_000

const usdcRef = {
  chain: 'solana',
  id: SolanaMints.USDC,
  symbol: 'USDC',
  decimals: 6,
} as const

const solRef = {
  chain: 'solana',
  id: 'native',
  symbol: 'SOL',
  decimals: 9,
} as const

type State = Record<string, AccountInfo<Uint8Array>>

const setup = (pre: State, post: State, err: unknown = null) => {
  const lookup = (keys: PublicKey[]) =>
    keys.map((key) => pre[key.toBase58()] ?? null)
  return createMockConnection({
    getMultipleAccountsInfo: vi.fn(async (keys: PublicKey[]) => lookup(keys)),
    getFeeForMessage: vi.fn().mockResolvedValue({
      context: { slot: 1 },
      value: FEE,
    }),
    getAddressLookupTable: vi.fn().mockResolvedValue({
      context: { slot: 1 },
      value: null,
    }),
    simulateTransaction: vi.fn(
      async (
        _transaction: unknown,
        config: { accounts: { addresses: string[] } }
      ) => ({
        context: { slot: 1 },
        value: {
          err,
          logs: [],
          accounts: config.accounts.addresses.map((address) => {
            const info = post[address]
            return info ? simulatedAccount(info) : null
          }),
        },
      })
    ),
  })
}

const wallet = (lamports: number) =>
  accountInfo(lamports, new Uint8Array(0), SYSTEM_PROGRAM_ID)

const usdcAccount = (
  amount: bigint,
  delegate?: string,
  delegatedAmount?: bigint
) =>
  accountInfo(
    2_039_280,
    encodeTokenAccount({
      mint: SolanaMints.USDC,
      owner,
      amount,
      delegate,
      delegatedAmount,
    })
  )

const usdcMint = accountInfo(1_461_600, encodeMint(6))

const cpiApprove = () =>
  buildTransaction(owner, [
    new TransactionInstruction({
      programId: COFFER_POOL_PROGRAM_ID,
      keys: [
        { pubkey: new PublicKey(owner), isSigner: true, isWritable: true },
        { pubkey: new PublicKey(ownerUsdc), isSigner: false, isWritable: true },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      ],
      data: Buffer.from([1]),
    }),
  ])

const solTransfer = (lamports: number) =>
  buildTransaction(owner, [
    SystemProgram.transfer({
      fromPubkey: new PublicKey(owner),
      toPubkey: new PublicKey(recipient),
      lamports,
    }),
  ])

describe('reviewSolanaTransaction', () => {
  it('shows a SOL transfer as a balance delta with the fee apart', async () => {
    const { mock, connection } = setup(
      { [owner]: wallet(1_000_000_000) },
      {
        [owner]: wallet(1_000_000_000 - 100_000_000 - FEE),
        [recipient]: wallet(100_000_000),
      }
    )

    const review = await reviewSolanaTransaction(
      encodeTransaction(solTransfer(100_000_000)),
      owner,
      connection
    )

    expect(review).toEqual({
      status: 'ok',
      effects: [{ type: 'balance', token: solRef, delta: -100_000_000n }],
      warnings: [],
      fee: { ...solRef, raw: 5_000n },
      undeterminedReason: null,
      blockhash: FIXED_BLOCKHASH,
    })
    expect(mock.simulateTransaction).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        sigVerify: false,
        replaceRecentBlockhash: true,
        accounts: {
          encoding: 'base64',
          addresses: expect.arrayContaining([owner, recipient]),
        },
      })
    )
  })

  it('shows an SPL approve made through CPI as an approval', async () => {
    const { connection } = setup(
      {
        [owner]: wallet(1_000_000_000),
        [ownerUsdc]: usdcAccount(10_000_000n),
        [SolanaMints.USDC]: usdcMint,
      },
      {
        [owner]: wallet(1_000_000_000 - FEE),
        [ownerUsdc]: usdcAccount(10_000_000n, spender, 5_000_000n),
      }
    )

    const review = await reviewSolanaTransaction(
      encodeTransaction(cpiApprove()),
      owner,
      connection
    )

    expect(review.status).toBe('ok')
    expect(review.effects).toEqual([
      { type: 'approval', token: usdcRef, spender, amount: 5_000_000n },
    ])
    expect(review.warnings).toEqual([])
  })

  it('marks an unlimited approval', async () => {
    const { connection } = setup(
      {
        [owner]: wallet(1_000_000_000),
        [ownerUsdc]: usdcAccount(10_000_000n),
        [SolanaMints.USDC]: usdcMint,
      },
      {
        [owner]: wallet(1_000_000_000 - FEE),
        [ownerUsdc]: usdcAccount(10_000_000n, spender, U64_MAX),
      }
    )

    const review = await reviewSolanaTransaction(
      encodeTransaction(cpiApprove()),
      owner,
      connection
    )

    expect(review.effects).toEqual([
      { type: 'approval', token: usdcRef, spender, amount: 'unlimited' },
    ])
    expect(review.warnings).toEqual(['unlimitedApproval'])
  })

  it('shows token deltas and a Token-2022 transfer hook', async () => {
    const extension = new Uint8Array(4 + 64)
    const view = new DataView(extension.buffer)
    view.setUint16(0, TokenLayout.transferHookExtension, true)
    view.setUint16(2, 64, true)
    extension.set(new PublicKey(fixtureAddress(17)).toBytes(), 4 + 32)
    const hookAccount = (amount: bigint) =>
      accountInfo(
        2_039_280,
        encodeTokenAccount({ mint: hookMint, owner, amount }),
        TOKEN_2022_PROGRAM_ID
      )
    const { connection } = setup(
      {
        [owner]: wallet(1_000_000_000),
        [ownerUsdc]: usdcAccount(10_000_000n),
        [ownerHookAccount]: hookAccount(0n),
        [SolanaMints.USDC]: usdcMint,
        [hookMint]: accountInfo(
          1_461_600,
          encodeMint(4, extension),
          TOKEN_2022_PROGRAM_ID
        ),
      },
      {
        [owner]: wallet(1_000_000_000 - FEE),
        [ownerUsdc]: usdcAccount(7_000_000n),
        [ownerHookAccount]: hookAccount(25_000n),
      }
    )
    const transaction = buildTransaction(owner, [
      new TransactionInstruction({
        programId: COFFER_POOL_PROGRAM_ID,
        keys: [
          { pubkey: new PublicKey(owner), isSigner: true, isWritable: true },
          {
            pubkey: new PublicKey(ownerUsdc),
            isSigner: false,
            isWritable: true,
          },
          {
            pubkey: new PublicKey(ownerHookAccount),
            isSigner: false,
            isWritable: true,
          },
        ],
        data: Buffer.from([2]),
      }),
    ])

    const review = await reviewSolanaTransaction(
      encodeTransaction(transaction),
      owner,
      connection
    )

    expect(review.status).toBe('ok')
    expect(review.effects).toEqual([
      { type: 'balance', token: usdcRef, delta: -3_000_000n },
      {
        type: 'balance',
        token: {
          chain: 'solana',
          id: hookMint,
          symbol: `${hookMint.slice(0, 4)}…${hookMint.slice(-4)}`,
          decimals: 4,
        },
        delta: 25_000n,
      },
    ])
    expect(review.warnings).toEqual(['transferHook'])
  })

  it('returns wouldFail when the simulation errors', async () => {
    const { connection } = setup(
      { [owner]: wallet(1_000) },
      { [owner]: wallet(1_000) },
      { InstructionError: [0, { Custom: 1 }] }
    )

    const review = await reviewSolanaTransaction(
      encodeTransaction(solTransfer(100_000_000)),
      owner,
      connection
    )

    expect(review.status).toBe('wouldFail')
    expect(review.effects).toEqual([])
    expect(review.warnings).toEqual(['wouldFail'])
  })

  it('warns about a program outside the allowlist', async () => {
    const { connection } = setup(
      { [owner]: wallet(1_000_000_000) },
      { [owner]: wallet(1_000_000_000 - FEE) }
    )
    const transaction = buildTransaction(owner, [
      new TransactionInstruction({
        programId: new PublicKey(unknownProgram),
        keys: [
          { pubkey: new PublicKey(owner), isSigner: true, isWritable: true },
        ],
        data: Buffer.from([9]),
      }),
    ])

    const review = await reviewSolanaTransaction(
      encodeTransaction(transaction),
      owner,
      connection
    )

    expect(review.status).toBe('ok')
    expect(review.effects).toEqual([])
    expect(review.warnings).toEqual(['unknownProgram'])
  })

  it('is undetermined when an address lookup table cannot be resolved', async () => {
    const { mock, connection } = setup({}, {})
    const table = new AddressLookupTableAccount({
      key: new PublicKey(fixtureAddress(18)),
      state: {
        deactivationSlot: U64_MAX,
        lastExtendedSlot: 0,
        lastExtendedSlotStartIndex: 0,
        authority: undefined,
        addresses: [new PublicKey(recipient)],
      },
    })
    const transaction = buildTransaction(
      owner,
      [
        SystemProgram.transfer({
          fromPubkey: new PublicKey(owner),
          toPubkey: new PublicKey(recipient),
          lamports: 1,
        }),
      ],
      [table]
    )
    expect(transaction.message.addressTableLookups).toHaveLength(1)

    const review = await reviewSolanaTransaction(
      encodeTransaction(transaction),
      owner,
      connection
    )

    expect(review.status).toBe('undetermined')
    expect(review.undeterminedReason).toBe('lookupTableUnavailable')
    expect(review.effects).toEqual([])
    expect(mock.simulateTransaction).not.toHaveBeenCalled()
  })
})
