import type { Hex } from 'viem'

import { setAvalancheTransport } from './client'
import { confirmEvmTransaction } from './confirm'
import { createRpcMock } from './rpcMock'

const hash: Hex = `0x${'ab'.repeat(32)}`

const receipt = (status: Hex) => ({
  transactionHash: hash,
  transactionIndex: '0x0',
  blockHash: `0x${'cd'.repeat(32)}`,
  blockNumber: '0x10',
  from: '0x9858EfFD232B4033E47d90003D41EC34EcaEda94',
  to: '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E',
  cumulativeGasUsed: '0xc350',
  gasUsed: '0xc350',
  effectiveGasPrice: '0x6fc23ac00',
  contractAddress: null,
  logs: [],
  logsBloom: `0x${'00'.repeat(256)}`,
  status,
  type: '0x2',
})

afterEach(() => {
  setAvalancheTransport(null)
})

describe('confirmEvmTransaction', () => {
  it('maps a successful receipt to confirmed', async () => {
    setAvalancheTransport(
      createRpcMock({ eth_getTransactionReceipt: () => receipt('0x1') })
        .transport
    )

    expect(await confirmEvmTransaction(hash)).toBe('confirmed')
  })

  it('maps a reverted receipt to failed', async () => {
    setAvalancheTransport(
      createRpcMock({ eth_getTransactionReceipt: () => receipt('0x0') })
        .transport
    )

    expect(await confirmEvmTransaction(hash)).toBe('failed')
  })

  it('gives unknown when no receipt arrives in time', async () => {
    setAvalancheTransport(
      createRpcMock({
        eth_getTransactionReceipt: () => null,
        eth_getTransactionByHash: () => null,
        eth_blockNumber: () => '0x10',
      }).transport
    )

    expect(await confirmEvmTransaction(hash, 50)).toBe('unknown')
  })
})
