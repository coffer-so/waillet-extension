import { ed25519 } from '@noble/curves/ed25519.js'
import {
  PublicKey,
  SystemProgram,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'
import bs58 from 'bs58'

import { LockedError, StaleReviewError } from '@/shared/lib/errors'
import type { SignRequest } from '@/shared/types/review'
import { createFakeKeys, TEST_ADDRESSES } from '@/test-utils/fakes'

import { solanaAdapter } from './adapter'
import { SYSTEM_PROGRAM_ID } from './constants'
import { fromBase64, toBase64 } from './encoding'
import type * as SignModule from './sign'
import { buildSignInMessage } from './signInMessage'
import {
  accountInfo,
  buildTransaction,
  createMockConnection,
  encodeTransaction,
  FIXED_BLOCKHASH,
  fixtureAddress,
  simulatedAccount,
} from './testFixtures'
import type { MockConnection } from './testFixtures'
import { verifyTransferPlan } from './transferPlan'

const holder = vi.hoisted(() => ({ connection: null as unknown }))

vi.mock('./rpc', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getConnection: () => holder.connection,
}))

const swap = vi.hoisted(() => ({ build: vi.fn() }))

const lock = vi.hoisted(() => ({ get: vi.fn() }))

vi.mock('@/shared/lib/session/client', () => ({
  session: { get: lock.get },
}))

const signer = vi.hoisted(() => ({
  transaction: vi.fn(),
  message: vi.fn(),
}))

vi.mock('./sign', async (importOriginal) => {
  const actual = await importOriginal<typeof SignModule>()
  signer.transaction.mockImplementation(actual.signSolanaTransaction)
  signer.message.mockImplementation(actual.signSolanaMessage)
  return {
    ...actual,
    signSolanaTransaction: signer.transaction,
    signSolanaMessage: signer.message,
  }
})

vi.mock('./cofferSwap', () => ({ buildCofferSwap: swap.build }))

const owner: string = TEST_ADDRESSES.solana
const recipient = fixtureAddress(21)
const ownerKey = new PublicKey(owner).toBytes()
const dappSource = {
  type: 'dapp',
  origin: 'https://app.coffer.so',
  requestId: 'r1',
} as const
const agentSource = { type: 'agent', chatSession: 's1' } as const

const wallet = (lamports: number) =>
  accountInfo(lamports, new Uint8Array(0), SYSTEM_PROGRAM_ID)

const install = (overrides: MockConnection = {}) => {
  const { mock, connection } = createMockConnection({
    getMultipleAccountsInfo: vi.fn(async (keys: PublicKey[]) =>
      keys.map((key) => (key.toBase58() === owner ? wallet(10 ** 9) : null))
    ),
    getFeeForMessage: vi
      .fn()
      .mockResolvedValue({ context: { slot: 1 }, value: 5_000 }),
    simulateTransaction: vi.fn(
      async (_tx: unknown, config: { accounts: { addresses: string[] } }) => ({
        context: { slot: 1 },
        value: {
          err: null,
          logs: [],
          accounts: config.accounts.addresses.map((address) =>
            address === owner
              ? simulatedAccount(wallet(10 ** 9 - 1_000 - 5_000))
              : simulatedAccount(wallet(1_000))
          ),
        },
      })
    ),
    isBlockhashValid: vi
      .fn()
      .mockResolvedValue({ context: { slot: 1 }, value: true }),
    getBlockHeight: vi.fn().mockResolvedValue(100),
    sendRawTransaction: vi.fn(async (raw: Uint8Array) =>
      bs58.encode(VersionedTransaction.deserialize(raw).signatures[0]!)
    ),
    getSignatureStatuses: vi.fn().mockResolvedValue({
      context: { slot: 1 },
      value: [
        {
          slot: 1,
          confirmations: null,
          err: null,
          confirmationStatus: 'finalized',
        },
      ],
    }),
    ...overrides,
  })
  holder.connection = connection
  return mock
}

const transfer = (payer = owner) =>
  encodeTransaction(
    buildTransaction(payer, [
      SystemProgram.transfer({
        fromPubkey: new PublicKey(payer),
        toPubkey: new PublicKey(recipient),
        lamports: 1_000,
      }),
    ])
  )

const transactionRequest = (submit: boolean, payer = owner): SignRequest => ({
  kind: 'solana.transaction',
  source: dappSource,
  transaction: transfer(payer),
  submit,
})

const verifySigned = (signedTransaction: string) => {
  const transaction = VersionedTransaction.deserialize(
    fromBase64(signedTransaction)
  )
  return ed25519.verify(
    transaction.signatures[0]!,
    transaction.message.serialize(),
    ownerKey
  )
}

beforeEach(() => {
  lock.get.mockReset()
  lock.get.mockResolvedValue([1, 2, 3])
  signer.transaction.mockClear()
  signer.message.mockClear()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('solanaAdapter.review', () => {
  it('stamps a transaction review with the recipient as counterparty', async () => {
    install()
    const request = transactionRequest(false)

    const review = await solanaAdapter.review(request, owner)

    expect(review.request).toBe(request)
    expect(review.status).toBe('ok')
    expect(review.counterparty).toBe(recipient)
    expect(review.effects).toEqual([
      expect.objectContaining({ type: 'balance', delta: -1_000n }),
    ])
  })

  it('reviews a message as ok with no effects', async () => {
    install()
    const request: SignRequest = {
      kind: 'solana.message',
      source: dappSource,
      message: toBase64(new TextEncoder().encode('hello')),
    }

    const review = await solanaAdapter.review(request, owner)

    expect(review).toEqual(
      expect.objectContaining({
        status: 'ok',
        effects: [],
        warnings: [],
        fee: null,
        counterparty: dappSource.origin,
      })
    )
  })
})

describe('solanaAdapter.execute', () => {
  it('signs without submitting and the signature verifies', async () => {
    const mock = install()
    const request = transactionRequest(false)
    await solanaAdapter.review(request, owner)

    const result = await solanaAdapter.execute(request, createFakeKeys())

    expect(result.kind).toBe('solana.signed')
    if (result.kind !== 'solana.signed') {
      return
    }
    expect(verifySigned(result.signedTransaction)).toBe(true)
    expect(mock.sendRawTransaction).not.toHaveBeenCalled()
  })

  it('submits once and returns the base58 signature', async () => {
    const mock = install()
    const request = transactionRequest(true)
    await solanaAdapter.review(request, owner)

    const result = await solanaAdapter.execute(request, createFakeKeys())

    expect(mock.sendRawTransaction).toHaveBeenCalledTimes(1)
    const raw = mock.sendRawTransaction?.mock.calls[0]?.[0] as Uint8Array
    expect(result).toEqual({
      kind: 'solana.submitted',
      signature: bs58.encode(
        VersionedTransaction.deserialize(raw).signatures[0]!
      ),
    })
    expect(verifySigned(toBase64(raw))).toBe(true)
  })

  it('keeps the original signature when the send times out', async () => {
    install({
      sendRawTransaction: vi.fn().mockRejectedValue(new TypeError('timeout')),
    })
    const request = transactionRequest(true)
    await solanaAdapter.review(request, owner)

    const result = await solanaAdapter.execute(request, createFakeKeys())

    expect(result.kind).toBe('solana.submitted')
    if (result.kind === 'solana.submitted') {
      expect(bs58.decode(result.signature)).toHaveLength(64)
    }
  })

  it('refuses a request that was never reviewed', async () => {
    install()
    await expect(
      solanaAdapter.execute(transactionRequest(true), createFakeKeys())
    ).rejects.toBeInstanceOf(StaleReviewError)
  })

  it('refuses a review older than the TTL', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(1_000_000)
    const mock = install()
    const request = transactionRequest(true)
    await solanaAdapter.review(request, owner)
    vi.setSystemTime(1_000_000 + 60_001)

    await expect(
      solanaAdapter.execute(request, createFakeKeys())
    ).rejects.toBeInstanceOf(StaleReviewError)
    expect(mock.sendRawTransaction).not.toHaveBeenCalled()
  })

  it('refuses when the blockhash expired since the review', async () => {
    const mock = install({
      isBlockhashValid: vi
        .fn()
        .mockResolvedValueOnce({ context: { slot: 1 }, value: true })
        .mockResolvedValue({ context: { slot: 1 }, value: false }),
    })
    const request = transactionRequest(true)
    const review = await solanaAdapter.review(request, owner)
    expect(review.status).toBe('ok')

    await expect(
      solanaAdapter.execute(request, createFakeKeys())
    ).rejects.toBeInstanceOf(StaleReviewError)
    expect(mock.sendRawTransaction).not.toHaveBeenCalled()
  })

  it('refuses an agent plan past its lastValidBlockHeight', async () => {
    const destination = new PublicKey(
      ed25519.getPublicKey(new Uint8Array(32).fill(21))
    )
    const mock = install({
      getBlockHeight: vi.fn().mockResolvedValue(501),
      getMultipleAccountsInfo: vi.fn(async (keys: PublicKey[]) =>
        keys.map((key) =>
          key.toBase58() === owner
            ? wallet(10 ** 9)
            : key.equals(destination)
              ? wallet(1_000_000)
              : null
        )
      ),
      simulateTransaction: vi.fn(
        async (
          _tx: unknown,
          config: { accounts: { addresses: string[] } }
        ) => ({
          context: { slot: 1 },
          value: {
            err: null,
            logs: [],
            accounts: config.accounts.addresses.map((address) =>
              simulatedAccount(
                wallet(address === owner ? 10 ** 9 - 6_000 : 1_001_000)
              )
            ),
          },
        })
      ),
    })
    const plan = {
      id: '7df217dc-d131-4f34-8148-6abc3ae50000',
      network: 'mainnet',
      sender: owner,
      recipient: destination.toBase58(),
      amount: '1000',
      decimals: 9,
      mint: null,
      source: null,
      destination: null,
      fee: '5000',
      program: 'native',
      createDestination: false,
      rent: '0',
      message: toBase64(
        new TransactionMessage({
          payerKey: new PublicKey(owner),
          recentBlockhash: FIXED_BLOCKHASH,
          instructions: [
            SystemProgram.transfer({
              fromPubkey: new PublicKey(owner),
              toPubkey: destination,
              lamports: 1_000,
            }),
          ],
        })
          .compileToLegacyMessage()
          .serialize()
      ),
      lastValidBlockHeight: 500,
    } as const
    const expired = verifyTransferPlan(plan, owner)
    expect((await solanaAdapter.review(expired, owner)).status).toBe('ok')

    await expect(
      solanaAdapter.execute(expired, createFakeKeys())
    ).rejects.toBeInstanceOf(StaleReviewError)
    expect(mock.getBlockHeight).toHaveBeenCalledWith('confirmed')
    expect(signer.transaction).not.toHaveBeenCalled()
    expect(mock.sendRawTransaction).not.toHaveBeenCalled()

    mock.getBlockHeight?.mockResolvedValue(500)
    const fresh = verifyTransferPlan(plan, owner)
    expect((await solanaAdapter.review(fresh, owner)).status).toBe('ok')

    await expect(
      solanaAdapter.execute(fresh, createFakeKeys())
    ).resolves.toEqual(expect.objectContaining({ kind: 'solana.submitted' }))
    expect(signer.transaction).toHaveBeenCalledTimes(1)
    expect(mock.sendRawTransaction).toHaveBeenCalledTimes(1)
  })

  it('never signs the same review twice', async () => {
    const mock = install()
    const request = transactionRequest(true)
    await solanaAdapter.review(request, owner)
    await solanaAdapter.execute(request, createFakeKeys())

    await expect(
      solanaAdapter.execute(request, createFakeKeys())
    ).rejects.toBeInstanceOf(StaleReviewError)
    expect(mock.sendRawTransaction).toHaveBeenCalledTimes(1)
  })

  it('rejects a signer that is not the fee payer', async () => {
    const mock = install()
    const request = transactionRequest(true, fixtureAddress(22))
    const review = await solanaAdapter.review(request, owner)

    expect(review.status).toBe('wouldFail')
    expect(review.undeterminedReason).toBe('feePayerNotWallet')
    await expect(
      solanaAdapter.execute(request, createFakeKeys())
    ).rejects.toBeInstanceOf(StaleReviewError)
    expect(mock.simulateTransaction).not.toHaveBeenCalled()
    expect(mock.sendRawTransaction).not.toHaveBeenCalled()
  })

  it('refuses a dApp transaction whose blockhash already expired and does not stamp it', async () => {
    const mock = install({
      isBlockhashValid: vi
        .fn()
        .mockResolvedValue({ context: { slot: 1 }, value: false }),
    })
    const request = transactionRequest(true)

    const review = await solanaAdapter.review(request, owner)

    expect(review.status).toBe('wouldFail')
    expect(review.undeterminedReason).toBe('blockhashExpired')
    mock.isBlockhashValid?.mockResolvedValue({
      context: { slot: 1 },
      value: true,
    })
    await expect(
      solanaAdapter.execute(request, createFakeKeys())
    ).rejects.toBeInstanceOf(StaleReviewError)
    expect(mock.sendRawTransaction).not.toHaveBeenCalled()
  })

  it('fails closed when the wallet locks during the chain checks', async () => {
    const valid = { context: { slot: 1 }, value: true }
    const mock = install({
      isBlockhashValid: vi
        .fn()
        .mockResolvedValueOnce(valid)
        .mockImplementationOnce(async () => {
          lock.get.mockResolvedValue(null)
          return valid
        }),
    })
    const request = transactionRequest(true)
    await solanaAdapter.review(request, owner)

    await expect(
      solanaAdapter.execute(request, createFakeKeys())
    ).rejects.toBeInstanceOf(LockedError)
    expect(signer.transaction).not.toHaveBeenCalled()
    expect(mock.sendRawTransaction).not.toHaveBeenCalled()
  })

  it('does not sign a message once the wallet locked', async () => {
    install()
    const request: SignRequest = {
      kind: 'solana.message',
      source: dappSource,
      message: toBase64(new TextEncoder().encode('hello')),
    }
    await solanaAdapter.review(request, owner)
    lock.get.mockResolvedValue(null)

    await expect(
      solanaAdapter.execute(request, createFakeKeys())
    ).rejects.toBeInstanceOf(LockedError)
    expect(signer.message).not.toHaveBeenCalled()
  })

  it('signs message bytes as base64', async () => {
    install()
    const bytes = new TextEncoder().encode('hello coffer')
    const request: SignRequest = {
      kind: 'solana.message',
      source: dappSource,
      message: toBase64(bytes),
    }
    await solanaAdapter.review(request, owner)

    const result = await solanaAdapter.execute(request, createFakeKeys())

    expect(result.kind).toBe('signature')
    if (result.kind === 'signature') {
      expect(
        ed25519.verify(fromBase64(result.signature), bytes, ownerKey)
      ).toBe(true)
    }
  })

  it('refuses to sign transaction bytes as a message', async () => {
    install()
    const transaction = VersionedTransaction.deserialize(fromBase64(transfer()))
    const request: SignRequest = {
      kind: 'solana.message',
      source: dappSource,
      message: toBase64(transaction.message.serialize()),
    }

    const review = await solanaAdapter.review(request, owner)

    expect(review.status).toBe('wouldFail')
    expect(review.undeterminedReason).toBe('messageIsTransaction')
    await expect(
      solanaAdapter.execute(request, createFakeKeys())
    ).rejects.toThrow()
  })

  it('signs the Sign-In-With-Solana text', async () => {
    install()
    const input = { domain: 'app.coffer.so', nonce: 'n0nce123' }
    const request: SignRequest = {
      kind: 'solana.signIn',
      source: dappSource,
      input,
    }
    await solanaAdapter.review(request, owner)

    const result = await solanaAdapter.execute(request, createFakeKeys())

    expect(result.kind).toBe('signature')
    if (result.kind === 'signature') {
      const text = new TextEncoder().encode(buildSignInMessage(input, owner))
      expect(ed25519.verify(fromBase64(result.signature), text, ownerKey)).toBe(
        true
      )
    }
  })

  it('refuses a sign-in for another domain', async () => {
    install()
    const request: SignRequest = {
      kind: 'solana.signIn',
      source: dappSource,
      input: { domain: 'evil.example' },
    }

    const review = await solanaAdapter.review(request, owner)

    expect(review.status).toBe('wouldFail')
    expect(review.undeterminedReason).toBe('signInDomainMismatch')
    await expect(
      solanaAdapter.execute(request, createFakeKeys())
    ).rejects.toThrow()
  })
})

describe('solanaAdapter.confirm', () => {
  it('maps a finalized submission to confirmed', async () => {
    install()
    await expect(
      solanaAdapter.confirm({ kind: 'solana.submitted', signature: 'sig' })
    ).resolves.toBe('confirmed')
  })

  it('treats a local signature as complete', async () => {
    await expect(
      solanaAdapter.confirm({ kind: 'signature', signature: 'AA==' })
    ).resolves.toBe('confirmed')
    await expect(
      solanaAdapter.confirm({
        kind: 'solana.signed',
        signedTransaction: 'AA==',
      })
    ).resolves.toBe('unknown')
  })
})

describe('solanaAdapter.buildAction', () => {
  beforeEach(() => {
    swap.build.mockReset()
  })

  it('builds Coffer swaps', async () => {
    const intent = {
      family: 'coffer',
      op: 'swap',
      amount: '1',
      tokenIn: 'SOL',
      tokenOut: 'USDC',
      slippageBps: 50,
    } as const
    const built: SignRequest[] = [
      {
        kind: 'solana.transaction',
        source: agentSource,
        transaction: 'AA==',
        submit: true,
      },
    ]
    swap.build.mockResolvedValueOnce(built)

    expect(await solanaAdapter.buildAction(intent, owner)).toBe(built)
    expect(swap.build).toHaveBeenCalledWith(intent, owner)
  })

  it('refuses other action families', async () => {
    await expect(
      solanaAdapter.buildAction(
        { family: 'avalanche', op: 'aaveSupply', amount: '1', token: 'USDC' },
        owner
      )
    ).rejects.toThrow('Unsupported action')
    expect(swap.build).not.toHaveBeenCalled()
  })
})

describe('solanaAdapter request source', () => {
  it('names the recipient of an agent transaction', async () => {
    install()
    const request: SignRequest = {
      kind: 'solana.transaction',
      source: agentSource,
      transaction: transfer(),
      submit: true,
    }

    const review = await solanaAdapter.review(request, owner)

    expect(review.counterparty).toBe(recipient)
  })

  it('keeps the dApp origin when a transaction moves nothing to anyone', async () => {
    install()
    const request: SignRequest = {
      kind: 'solana.transaction',
      source: dappSource,
      transaction: encodeTransaction(buildTransaction(owner, [])),
      submit: false,
    }

    const review = await solanaAdapter.review(request, owner)

    expect(review.counterparty).toBe(dappSource.origin)
  })

  it('has no counterparty for agent requests', async () => {
    install()
    const request: SignRequest = {
      kind: 'solana.message',
      source: agentSource,
      message: toBase64(new Uint8Array([1, 2, 3])),
    }

    const review = await solanaAdapter.review(request, owner)

    expect(review.counterparty).toBeNull()
  })
})
