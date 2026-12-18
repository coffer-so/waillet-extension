import { confirmSolanaSignature } from './confirm'
import { createMockConnection } from './testFixtures'

const statuses = (...values: unknown[]) => {
  const fn = vi.fn()
  for (const value of values) {
    fn.mockResolvedValueOnce({ context: { slot: 1 }, value: [value] })
  }
  fn.mockResolvedValue({ context: { slot: 1 }, value: [null] })
  return fn
}

const status = (confirmationStatus: string, err: unknown = null) => ({
  slot: 1,
  confirmations: null,
  err,
  confirmationStatus,
})

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('confirmSolanaSignature', () => {
  it.each(['confirmed', 'finalized'])('maps %s to confirmed', async (level) => {
    const { connection } = createMockConnection({
      getSignatureStatuses: statuses(status(level)),
    })

    await expect(confirmSolanaSignature(connection, 'sig')).resolves.toBe(
      'confirmed'
    )
  })

  it('maps an error to failed', async () => {
    const { connection } = createMockConnection({
      getSignatureStatuses: statuses(
        status('confirmed', { InstructionError: [0, 'Custom'] })
      ),
    })

    await expect(confirmSolanaSignature(connection, 'sig')).resolves.toBe(
      'failed'
    )
  })

  it('keeps polling through processed and RPC errors', async () => {
    const getSignatureStatuses = vi
      .fn()
      .mockRejectedValueOnce(new Error('fetch failed'))
      .mockResolvedValueOnce({ context: { slot: 1 }, value: [null] })
      .mockResolvedValueOnce({
        context: { slot: 1 },
        value: [status('processed')],
      })
      .mockResolvedValue({
        context: { slot: 1 },
        value: [status('finalized')],
      })
    const { connection } = createMockConnection({ getSignatureStatuses })

    const pending = confirmSolanaSignature(connection, 'sig')
    await vi.advanceTimersByTimeAsync(10_000)

    await expect(pending).resolves.toBe('confirmed')
  })

  it('gives unknown when nothing shows up within 60 s', async () => {
    const { mock, connection } = createMockConnection({
      getSignatureStatuses: statuses(),
    })

    const pending = confirmSolanaSignature(connection, 'sig')
    await vi.advanceTimersByTimeAsync(59_000)
    let settled = false
    void pending.then(() => {
      settled = true
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(2_000)

    await expect(pending).resolves.toBe('unknown')
    expect(mock.getSignatureStatuses).toHaveBeenCalledWith(['sig'], {
      searchTransactionHistory: true,
    })
  })
})
