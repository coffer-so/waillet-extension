import { SendTransactionError } from '@solana/web3.js'

import { submitSolanaTransaction } from './submit'
import { createMockConnection } from './testFixtures'

const raw = new Uint8Array([1, 2, 3])
const signature = 'originalSignature'

afterEach(() => {
  vi.useRealTimers()
})

describe('submitSolanaTransaction', () => {
  it('sends once with preflight and bounded retries', async () => {
    const { mock, connection } = createMockConnection({
      sendRawTransaction: vi.fn().mockResolvedValue(signature),
    })

    await expect(
      submitSolanaTransaction(connection, raw, signature)
    ).resolves.toBe(signature)
    expect(mock.sendRawTransaction).toHaveBeenCalledTimes(1)
    expect(mock.sendRawTransaction).toHaveBeenCalledWith(raw, {
      skipPreflight: false,
      maxRetries: 3,
    })
  })

  it('keeps the original signature when the send fails in transit', async () => {
    const { mock, connection } = createMockConnection({
      sendRawTransaction: vi
        .fn()
        .mockRejectedValue(new TypeError('fetch failed')),
    })

    await expect(
      submitSolanaTransaction(connection, raw, signature)
    ).resolves.toBe(signature)
    expect(mock.sendRawTransaction).toHaveBeenCalledTimes(1)
  })

  it('keeps the original signature when the send times out', async () => {
    vi.useFakeTimers()
    const { mock, connection } = createMockConnection({
      sendRawTransaction: vi.fn(() => new Promise(() => undefined)),
    })

    const pending = submitSolanaTransaction(connection, raw, signature, 1_000)
    await vi.advanceTimersByTimeAsync(1_000)

    await expect(pending).resolves.toBe(signature)
    expect(mock.sendRawTransaction).toHaveBeenCalledTimes(1)
  })

  it('rethrows a rejected preflight', async () => {
    const error = new SendTransactionError({
      action: 'simulate',
      signature: '',
      transactionMessage: 'insufficient funds',
    })
    const { connection } = createMockConnection({
      sendRawTransaction: vi.fn().mockRejectedValue(error),
    })

    await expect(
      submitSolanaTransaction(connection, raw, signature)
    ).rejects.toBe(error)
  })
})
