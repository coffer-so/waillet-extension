import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { setAgentToken } from '../../instances/agent'
import { mockAgentAdapter } from '../../instances/mockAgentAdapter'
import { ApiRoutes } from '../../routes'

import { getWallet } from './index'

describe('getWallet', () => {
  let restore = () => {}

  afterEach(() => {
    restore()
    setAgentToken(null)
  })

  it('reads the wallet with the bearer token', async () => {
    const wallet = {
      network: 'mainnet',
      address: TEST_ADDRESSES.solana,
      assets: [],
    }
    const mock = mockAgentAdapter(() => ({ status: 200, data: wallet }))
    restore = mock.restore
    setAgentToken('token-1')

    expect(await getWallet()).toEqual(wallet)
    expect(mock.calls[0]).toMatchObject({
      method: 'get',
      url: ApiRoutes.wallet,
      headers: { Authorization: 'Bearer token-1' },
    })
  })
})
