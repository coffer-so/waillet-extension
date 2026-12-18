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
    isBlockhashValid: vi
      .fn()
      .mockResolvedValue({ context: { slot: 1 }, value: true }),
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
      counterparty: recipient,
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

  it('recognizes a newly issued Token-2022 LP only for its local Coffer create request', async () => {
    const lpMint = fixtureAddress(52)
    const lpAccount = fixtureAddress(53)
    const tx = encodeTransaction(
      buildTransaction(owner, [
        new TransactionInstruction({
          programId: COFFER_POOL_PROGRAM_ID,
          keys: [lpMint, lpAccount].map((address) => ({
            pubkey: new PublicKey(address),
            isSigner: false,
            isWritable: true,
          })),
          data: Buffer.from([1]),
        }),
      ])
    )
    const simulate = (mintData: Uint8Array, program = TOKEN_2022_PROGRAM_ID) =>
      setup(
        { [owner]: wallet(1_000_000_000) },
        {
          [owner]: wallet(1_000_000_000 - FEE),
          [lpMint]: accountInfo(2_000_000, mintData, program),
          [lpAccount]: accountInfo(
            2_000_000,
            encodeTokenAccount({ mint: lpMint, owner, amount: 1_000_000_000n }),
            TOKEN_2022_PROGRAM_ID
          ),
        }
      ).connection
    const mint = encodeMint(9, new Uint8Array(4))
    const connection = simulate(mint)
    const review = await reviewSolanaTransaction(
      tx,
      owner,
      connection,
      true,
      lpMint
    )
    expect(review.status).toBe('ok')
    expect(review.warnings).toEqual([])
    expect(review.effects).toMatchObject([
      {
        type: 'balance',
        token: { id: lpMint, decimals: 9 },
        delta: 1_000_000_000n,
      },
    ])
    const blocked = {
      status: 'undetermined',
      undeterminedReason: 'mintUnavailable',
    }
    for (const [local, expected] of [
      [false, lpMint],
      [true, undefined],
      [true, fixtureAddress(54)],
    ] as const) {
      await expect(
        reviewSolanaTransaction(tx, owner, connection, local, expected)
      ).resolves.toMatchObject(blocked)
    }
    const uninitialized = mint.slice()
    uninitialized[TokenLayout.mintIsInitialized] = 0
    for (const invalid of [
      simulate(mint, TOKEN_PROGRAM_ID),
      simulate(encodeMint(6, new Uint8Array(4))),
      simulate(uninitialized),
      simulate(new Uint8Array(0)),
    ]) {
      await expect(
        reviewSolanaTransaction(tx, owner, invalid, true, lpMint)
      ).resolves.toMatchObject(blocked)
    }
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

const attacker = fixtureAddress(30)
const recipientUsdc = fixtureAddress(31)
const recipientOwner = fixtureAddress(32)
const secondRecipient = fixtureAddress(33)
const ownerWsol = fixtureAddress(34)

const writable = (address: string) => ({
  pubkey: new PublicKey(address),
  isSigner: false,
  isWritable: true,
})

const ownerSigner = {
  pubkey: new PublicKey(owner),
  isSigner: true,
  isWritable: true,
}

const setAccountOwner = () =>
  buildTransaction(owner, [
    new TransactionInstruction({
      programId: TOKEN_PROGRAM_ID,
      keys: [writable(ownerUsdc), ownerSigner],
      data: Buffer.from([6, 2, 1, ...new PublicKey(attacker).toBytes()]),
    }),
  ])

const transferChecked = (destination: string, amount: bigint) => {
  const data = Buffer.alloc(10)
  data[0] = 12
  data.writeBigUInt64LE(amount, 1)
  data[9] = 6
  return new TransactionInstruction({
    programId: TOKEN_PROGRAM_ID,
    keys: [
      writable(ownerUsdc),
      {
        pubkey: new PublicKey(SolanaMints.USDC),
        isSigner: false,
        isWritable: false,
      },
      writable(destination),
      ownerSigner,
    ],
    data,
  })
}

const tokenAccountOf = (holder: string, amount: bigint) =>
  accountInfo(
    2_039_280,
    encodeTokenAccount({ mint: SolanaMints.USDC, owner: holder, amount })
  )

describe('reviewSolanaTransaction ownership changes', () => {
  it('refuses an SPL SetAuthority that hands the token account to someone else', async () => {
    const { connection } = setup(
      {
        [owner]: wallet(1_000_000_000),
        [ownerUsdc]: usdcAccount(10_000_000n),
        [SolanaMints.USDC]: usdcMint,
      },
      {
        [owner]: wallet(1_000_000_000 - FEE),
        [ownerUsdc]: tokenAccountOf(attacker, 10_000_000n),
      }
    )

    const review = await reviewSolanaTransaction(
      encodeTransaction(setAccountOwner()),
      owner,
      connection
    )

    expect(review.status).toBe('wouldFail')
    expect(review.undeterminedReason).toBe('ownershipChange')
    expect(review.effects).toEqual([])
  })

  it('refuses a new close authority on an owned token account', async () => {
    const { connection } = setup(
      {
        [owner]: wallet(1_000_000_000),
        [ownerUsdc]: usdcAccount(10_000_000n),
        [SolanaMints.USDC]: usdcMint,
      },
      {
        [owner]: wallet(1_000_000_000 - FEE),
        [ownerUsdc]: accountInfo(
          2_039_280,
          encodeTokenAccount({
            mint: SolanaMints.USDC,
            owner,
            amount: 10_000_000n,
            closeAuthority: attacker,
          })
        ),
      }
    )

    const review = await reviewSolanaTransaction(
      encodeTransaction(setAccountOwner()),
      owner,
      connection
    )

    expect(review.status).toBe('wouldFail')
    expect(review.undeterminedReason).toBe('ownershipChange')
  })

  it('refuses a System assign of the wallet account', async () => {
    const { connection } = setup(
      { [owner]: wallet(1_000_000_000) },
      {
        [owner]: accountInfo(
          1_000_000_000 - FEE,
          new Uint8Array(0),
          new PublicKey(attacker)
        ),
      }
    )
    const transaction = buildTransaction(owner, [
      SystemProgram.assign({
        accountPubkey: new PublicKey(owner),
        programId: new PublicKey(attacker),
      }),
    ])

    const review = await reviewSolanaTransaction(
      encodeTransaction(transaction),
      owner,
      connection
    )

    expect(review.status).toBe('wouldFail')
    expect(review.undeterminedReason).toBe('ownershipChange')
    expect(review.effects).toEqual([])
  })

  it('refuses space allocated on the wallet account', async () => {
    const { connection } = setup(
      { [owner]: wallet(1_000_000_000) },
      {
        [owner]: accountInfo(
          1_000_000_000 - FEE,
          new Uint8Array(64),
          SYSTEM_PROGRAM_ID
        ),
      }
    )
    const transaction = buildTransaction(owner, [
      SystemProgram.allocate({
        accountPubkey: new PublicKey(owner),
        space: 64,
      }),
    ])

    const review = await reviewSolanaTransaction(
      encodeTransaction(transaction),
      owner,
      connection
    )

    expect(review.status).toBe('wouldFail')
    expect(review.undeterminedReason).toBe('ownershipChange')
  })
})

describe('reviewSolanaTransaction counterparty', () => {
  it('names the owner of the destination token account', async () => {
    const { connection } = setup(
      {
        [owner]: wallet(1_000_000_000),
        [ownerUsdc]: usdcAccount(10_000_000n),
        [recipientUsdc]: tokenAccountOf(recipientOwner, 0n),
        [SolanaMints.USDC]: usdcMint,
      },
      {
        [owner]: wallet(1_000_000_000 - FEE),
        [ownerUsdc]: usdcAccount(7_000_000n),
        [recipientUsdc]: tokenAccountOf(recipientOwner, 3_000_000n),
      }
    )

    const review = await reviewSolanaTransaction(
      encodeTransaction(
        buildTransaction(owner, [transferChecked(recipientUsdc, 3_000_000n)])
      ),
      owner,
      connection
    )

    expect(review.status).toBe('ok')
    expect(review.counterparty).toBe(recipientOwner)
  })

  it('falls back to the destination token account address', async () => {
    const { connection } = setup(
      {
        [owner]: wallet(1_000_000_000),
        [ownerUsdc]: usdcAccount(10_000_000n),
        [SolanaMints.USDC]: usdcMint,
      },
      {
        [owner]: wallet(1_000_000_000 - FEE),
        [ownerUsdc]: usdcAccount(7_000_000n),
      }
    )

    const review = await reviewSolanaTransaction(
      encodeTransaction(
        buildTransaction(owner, [transferChecked(recipientUsdc, 3_000_000n)])
      ),
      owner,
      connection
    )

    expect(review.counterparty).toBe(recipientUsdc)
  })

  it('reads the recipient of an SPL Transfer', async () => {
    const data = Buffer.alloc(9)
    data[0] = 3
    data.writeBigUInt64LE(1_000n, 1)
    const { connection } = setup(
      {
        [owner]: wallet(1_000_000_000),
        [ownerUsdc]: usdcAccount(10_000_000n),
        [recipientUsdc]: tokenAccountOf(recipientOwner, 0n),
        [SolanaMints.USDC]: usdcMint,
      },
      {
        [owner]: wallet(1_000_000_000 - FEE),
        [ownerUsdc]: usdcAccount(9_999_000n),
        [recipientUsdc]: tokenAccountOf(recipientOwner, 1_000n),
      }
    )
    const transaction = buildTransaction(owner, [
      new TransactionInstruction({
        programId: TOKEN_PROGRAM_ID,
        keys: [writable(ownerUsdc), writable(recipientUsdc), ownerSigner],
        data,
      }),
    ])

    const review = await reviewSolanaTransaction(
      encodeTransaction(transaction),
      owner,
      connection
    )

    expect(review.counterparty).toBe(recipientOwner)
  })

  it('reads the recipient of a System transferWithSeed', async () => {
    const { connection } = setup(
      { [owner]: wallet(1_000_000_000) },
      { [owner]: wallet(1_000_000_000 - FEE) }
    )
    const transaction = buildTransaction(owner, [
      SystemProgram.transfer({
        fromPubkey: new PublicKey(fixtureAddress(35)),
        basePubkey: new PublicKey(owner),
        toPubkey: new PublicKey(recipient),
        lamports: 1_000,
        seed: 'seed',
        programId: SYSTEM_PROGRAM_ID,
      }),
    ])

    const review = await reviewSolanaTransaction(
      encodeTransaction(transaction),
      owner,
      connection
    )

    expect(review.counterparty).toBe(recipient)
  })

  it('does not name the wallet when SOL moves into its own token account', async () => {
    const wsolAccount = (amount: bigint) =>
      accountInfo(
        Number(amount) + 2_039_280,
        encodeTokenAccount({ mint: SolanaMints.wSOL, owner, amount })
      )
    const { connection } = setup(
      {
        [owner]: wallet(1_000_000_000),
        [ownerWsol]: wsolAccount(0n),
        [SolanaMints.wSOL]: accountInfo(1_461_600, encodeMint(9)),
      },
      {
        [owner]: wallet(1_000_000_000 - 1_000 - FEE),
        [ownerWsol]: wsolAccount(0n),
      }
    )
    const transaction = buildTransaction(owner, [
      SystemProgram.transfer({
        fromPubkey: new PublicKey(owner),
        toPubkey: new PublicKey(ownerWsol),
        lamports: 1_000,
      }),
    ])

    const review = await reviewSolanaTransaction(
      encodeTransaction(transaction),
      owner,
      connection
    )

    expect(review.counterparty).toBeNull()
  })

  it('is undetermined with several distinct recipients and names the first', async () => {
    const { connection } = setup(
      { [owner]: wallet(1_000_000_000) },
      { [owner]: wallet(1_000_000_000 - 2_000 - FEE) }
    )
    const transaction = buildTransaction(owner, [
      SystemProgram.transfer({
        fromPubkey: new PublicKey(owner),
        toPubkey: new PublicKey(recipient),
        lamports: 1_000,
      }),
      SystemProgram.transfer({
        fromPubkey: new PublicKey(owner),
        toPubkey: new PublicKey(secondRecipient),
        lamports: 1_000,
      }),
    ])

    const review = await reviewSolanaTransaction(
      encodeTransaction(transaction),
      owner,
      connection
    )

    expect(review.status).toBe('undetermined')
    expect(review.undeterminedReason).toBe('multipleRecipients')
    expect(review.counterparty).toBe(recipient)
    expect(review.effects).toEqual([
      { type: 'balance', token: solRef, delta: -2_000n },
    ])
  })

  it('keeps one recipient paid twice as ok', async () => {
    const { connection } = setup(
      { [owner]: wallet(1_000_000_000) },
      { [owner]: wallet(1_000_000_000 - 2_000 - FEE) }
    )
    const transaction = buildTransaction(owner, [
      SystemProgram.transfer({
        fromPubkey: new PublicKey(owner),
        toPubkey: new PublicKey(recipient),
        lamports: 1_000,
      }),
      SystemProgram.transfer({
        fromPubkey: new PublicKey(owner),
        toPubkey: new PublicKey(recipient),
        lamports: 1_000,
      }),
    ])

    const review = await reviewSolanaTransaction(
      encodeTransaction(transaction),
      owner,
      connection
    )

    expect(review.status).toBe('ok')
    expect(review.counterparty).toBe(recipient)
  })
})

describe('reviewSolanaTransaction preflight', () => {
  it('refuses a transaction whose fee payer is not the wallet', async () => {
    const { mock, connection } = setup(
      { [owner]: wallet(1_000_000_000) },
      { [owner]: wallet(1_000_000_000) }
    )
    const payer = fixtureAddress(36)
    const transaction = buildTransaction(payer, [
      SystemProgram.transfer({
        fromPubkey: new PublicKey(owner),
        toPubkey: new PublicKey(recipient),
        lamports: 1_000,
      }),
    ])

    const review = await reviewSolanaTransaction(
      encodeTransaction(transaction),
      owner,
      connection
    )

    expect(review.status).toBe('wouldFail')
    expect(review.undeterminedReason).toBe('feePayerNotWallet')
    expect(review.effects).toEqual([])
    expect(mock.simulateTransaction).not.toHaveBeenCalled()
  })

  it('refuses a transaction whose blockhash expired', async () => {
    const { mock, connection } = setup(
      { [owner]: wallet(1_000_000_000) },
      { [owner]: wallet(1_000_000_000 - 1_000 - FEE) }
    )
    mock.isBlockhashValid?.mockResolvedValue({
      context: { slot: 1 },
      value: false,
    })

    const review = await reviewSolanaTransaction(
      encodeTransaction(solTransfer(1_000)),
      owner,
      connection
    )

    expect(review.status).toBe('wouldFail')
    expect(review.undeterminedReason).toBe('blockhashExpired')
    expect(mock.isBlockhashValid).toHaveBeenCalledWith(FIXED_BLOCKHASH, {
      commitment: 'confirmed',
    })
    expect(mock.simulateTransaction).not.toHaveBeenCalled()
  })
})
