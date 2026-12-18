import { SOLANA_GENESIS_HASH } from '@/shared/config/chains'

import { assertMainnet, createConnection, WrongNetworkError } from './rpc'
import { createMockConnection } from './testFixtures'

describe('createConnection', () => {
  it('uses the configured RPC with confirmed commitment', () => {
    const connection = createConnection()
    expect(connection.commitment).toBe('confirmed')
    expect(connection.rpcEndpoint).toMatch(/^https?:\/\//)
  })
})

describe('assertMainnet', () => {
  it('reads the genesis hash once per connection', async () => {
    const { mock, connection } = createMockConnection()
    await assertMainnet(connection)
    await assertMainnet(connection)
    expect(mock.getGenesisHash).toHaveBeenCalledTimes(1)
  })

  it('rejects another cluster', async () => {
    const { connection } = createMockConnection({
      getGenesisHash: vi.fn().mockResolvedValue('devnetGenesis'),
    })
    await expect(assertMainnet(connection)).rejects.toBeInstanceOf(
      WrongNetworkError
    )
  })

  it('retries after an RPC failure', async () => {
    const { mock, connection } = createMockConnection({
      getGenesisHash: vi
        .fn()
        .mockRejectedValueOnce(new Error('fetch failed'))
        .mockResolvedValue(SOLANA_GENESIS_HASH),
    })
    await expect(assertMainnet(connection)).rejects.toThrow('fetch failed')
    await expect(assertMainnet(connection)).resolves.toBeUndefined()
    expect(mock.getGenesisHash).toHaveBeenCalledTimes(2)
  })
})
