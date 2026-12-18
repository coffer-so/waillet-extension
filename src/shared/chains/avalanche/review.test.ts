import {
  encodeFunctionData,
  encodeFunctionResult,
  maxUint256,
  toFunctionSelector,
} from 'viem'
import type { Hex } from 'viem'

import { AvalancheAddresses, TokenDictionary } from '@/shared/constants/tokens'
import { ChainNotAllowedError } from '@/shared/lib/errors'
import type { EvmAddress } from '@/shared/types/chain'
import type { SignRequest } from '@/shared/types/review'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { setAvalancheTransport } from './client'
import { AAVE_POOL_ABI, ERC20_ABI, NFT_ABI } from './constants'
import { reviewEvmRequest } from './review'
import { createRpcMock, hexQuantity, RpcMockError } from './rpcMock'
import type { RpcHandler } from './rpcMock'

const owner = TEST_ADDRESSES.avalanche
const stranger: EvmAddress = '0x1111111111111111111111111111111111111111'
const usdc = TokenDictionary.avalanche.USDC
const scam: EvmAddress = '0x2222222222222222222222222222222222222222'
const drainer: EvmAddress = '0x3333333333333333333333333333333333333333'
const scamToken = {
  chain: 'avalanche',
  id: scam,
  symbol: 'SCAM',
  decimals: 18,
} as const
const anonymousToken = {
  chain: 'avalanche',
  id: scam,
  symbol: '0x2222…2222',
  decimals: 0,
} as const
const gwei = 10n ** 9n
const baseFee = 25n * gwei
const priorityFee = 1n * gwei
const maxFeePerGas = (baseFee * 12n) / 10n + priorityFee
const gas = 50_000n

const source = { type: 'agent', chatSession: 'session' } as const
const dappSource = {
  type: 'dapp',
  origin: 'https://app.aave.com',
  requestId: 'r1',
} as const

const rpc = (overrides: Record<string, RpcHandler> = {}) => {
  const mock = createRpcMock({
    eth_call: () => '0x',
    eth_estimateGas: () => hexQuantity(gas),
    eth_getBlockByNumber: () => ({
      number: '0x1',
      hash: `0x${'11'.repeat(32)}`,
      parentHash: `0x${'22'.repeat(32)}`,
      timestamp: '0x1',
      baseFeePerGas: hexQuantity(baseFee),
      gasLimit: '0x1c9c380',
      gasUsed: '0x0',
      transactions: [],
    }),
    eth_maxPriorityFeePerGas: () => hexQuantity(priorityFee),
    eth_getBalance: () => hexQuantity(10n ** 18n),
    eth_getTransactionCount: () => hexQuantity(7),
    eth_getCode: () => '0x',
    ...overrides,
  })
  setAvalancheTransport(mock.transport)
  return mock
}

const transaction = (to: EvmAddress, data?: Hex, value?: bigint) =>
  ({
    kind: 'evm.transaction',
    source,
    transaction: {
      to,
      data,
      value: value === undefined ? undefined : hexQuantity(value),
    },
  }) satisfies SignRequest

const approve = (amount: bigint) =>
  transaction(
    AvalancheAddresses.USDC,
    encodeFunctionData({
      abi: ERC20_ABI,
      functionName: 'approve',
      args: [AvalancheAddresses.aavePool, amount],
    })
  )

const supply = (onBehalfOf: EvmAddress) =>
  transaction(
    AvalancheAddresses.aavePool,
    encodeFunctionData({
      abi: AAVE_POOL_ABI,
      functionName: 'supply',
      args: [AvalancheAddresses.USDC, 20_000_000n, onBehalfOf, 0],
    })
  )

const typedData = (domainChainId: number, primaryType = 'Mail') =>
  ({
    kind: 'evm.typedData',
    source: dappSource,
    typedData: JSON.stringify({
      types: {
        EIP712Domain: [
          { name: 'name', type: 'string' },
          { name: 'version', type: 'string' },
          { name: 'chainId', type: 'uint256' },
          { name: 'verifyingContract', type: 'address' },
        ],
        Permit: [
          { name: 'owner', type: 'address' },
          { name: 'spender', type: 'address' },
          { name: 'value', type: 'uint256' },
          { name: 'nonce', type: 'uint256' },
          { name: 'deadline', type: 'uint256' },
        ],
        Mail: [{ name: 'contents', type: 'string' }],
      },
      primaryType,
      domain: {
        name: 'USD Coin',
        version: '2',
        chainId: domainChainId,
        verifyingContract: AvalancheAddresses.USDC,
      },
      message:
        primaryType === 'Permit'
          ? {
              owner,
              spender: stranger,
              value: '1000000',
              nonce: '0',
              deadline: '9999999999',
            }
          : { contents: 'hello' },
    }),
  }) satisfies SignRequest

const symbolSelector = toFunctionSelector('symbol()')
const decimalsSelector = toFunctionSelector('decimals()')

const metadataCall: RpcHandler = (params) => {
  const { data } = params[0] as { data?: string }
  if (data === symbolSelector)
    return encodeFunctionResult({
      abi: ERC20_ABI,
      functionName: 'symbol',
      result: 'SCAM',
    })
  if (data === decimalsSelector)
    return encodeFunctionResult({
      abi: ERC20_ABI,
      functionName: 'decimals',
      result: 18,
    })
  return '0x'
}

const silentMetadataCall: RpcHandler = (params) => {
  const { data } = params[0] as { data?: string }
  if (data === symbolSelector || data === decimalsSelector)
    throw new RpcMockError(3, 'execution reverted', '0x')
  return '0x'
}

const tokenCall = (data: Hex) => transaction(scam, data)

afterEach(() => {
  setAvalancheTransport(null)
})

describe('reviewEvmRequest', () => {
  it('shows an exact approval effect for approve(Aave Pool, 20 USDC)', async () => {
    rpc()
    const request = approve(20_000_000n)

    const review = await reviewEvmRequest(request, owner)

    expect(review.request).toBe(request)
    expect(review.status).toBe('ok')
    expect(review.effects).toEqual([
      {
        type: 'approval',
        token: usdc,
        spender: AvalancheAddresses.aavePool,
        amount: 20_000_000n,
      },
    ])
    expect(review.warnings).toEqual([])
    expect(review.fee).toEqual({
      ...TokenDictionary.avalanche.AVAX,
      raw: gas * maxFeePerGas,
    })
    expect(review.counterparty).toBe(AvalancheAddresses.aavePool)
  })

  it('flags approve(maxUint256) as unlimited', async () => {
    rpc()

    const review = await reviewEvmRequest(approve(maxUint256), owner)

    expect(review.effects).toEqual([
      {
        type: 'approval',
        token: usdc,
        spender: AvalancheAddresses.aavePool,
        amount: 'unlimited',
      },
    ])
    expect(review.warnings).toContain('unlimitedApproval')
  })

  it('decodes approve(drainer, maxUint256) on a token outside the pinned list', async () => {
    rpc({ eth_call: metadataCall })

    const review = await reviewEvmRequest(
      tokenCall(
        encodeFunctionData({
          abi: ERC20_ABI,
          functionName: 'approve',
          args: [drainer, maxUint256],
        })
      ),
      owner
    )

    expect(review.status).toBe('ok')
    expect(review.effects).toEqual([
      {
        type: 'approval',
        token: scamToken,
        spender: drainer,
        amount: 'unlimited',
      },
    ])
    expect(review.warnings).toEqual(
      expect.arrayContaining(['unlimitedApproval', 'unknownContract'])
    )
    expect(review.counterparty).toBe(drainer)
    expect(review.undeterminedReason).toBeNull()
  })

  it('falls back to the shortened address and 0 decimals when metadata reads fail', async () => {
    rpc({ eth_call: silentMetadataCall })

    const review = await reviewEvmRequest(
      tokenCall(
        encodeFunctionData({
          abi: ERC20_ABI,
          functionName: 'increaseAllowance',
          args: [drainer, 500n],
        })
      ),
      owner
    )

    expect(review.status).toBe('ok')
    expect(review.effects).toEqual([
      {
        type: 'approval',
        token: anonymousToken,
        spender: drainer,
        amount: 500n,
      },
    ])
    expect(review.warnings).toEqual(['unknownContract'])
    expect(review.counterparty).toBe(drainer)
  })

  it('shows the debit of a transfer on a token outside the pinned list', async () => {
    rpc({ eth_call: metadataCall })

    const review = await reviewEvmRequest(
      tokenCall(
        encodeFunctionData({
          abi: ERC20_ABI,
          functionName: 'transfer',
          args: [stranger, 7n],
        })
      ),
      owner
    )

    expect(review.status).toBe('ok')
    expect(review.effects).toEqual([
      { type: 'balance', token: scamToken, delta: -7n },
    ])
    expect(review.counterparty).toBe(stranger)
  })

  it('shows the debit of transferFrom out of the owner account', async () => {
    rpc({ eth_call: metadataCall })

    const review = await reviewEvmRequest(
      tokenCall(
        encodeFunctionData({
          abi: ERC20_ABI,
          functionName: 'transferFrom',
          args: [owner, stranger, 9n],
        })
      ),
      owner
    )

    expect(review.status).toBe('ok')
    expect(review.effects).toEqual([
      { type: 'balance', token: scamToken, delta: -9n },
    ])
    expect(review.counterparty).toBe(stranger)
  })

  it('flags setApprovalForAll(operator, true) as an unlimited approval', async () => {
    rpc({ eth_call: silentMetadataCall })

    const grant = await reviewEvmRequest(
      tokenCall(
        encodeFunctionData({
          abi: NFT_ABI,
          functionName: 'setApprovalForAll',
          args: [drainer, true],
        })
      ),
      owner
    )
    const revoke = await reviewEvmRequest(
      tokenCall(
        encodeFunctionData({
          abi: NFT_ABI,
          functionName: 'setApprovalForAll',
          args: [drainer, false],
        })
      ),
      owner
    )

    expect(grant.status).toBe('ok')
    expect(grant.effects).toEqual([
      {
        type: 'approval',
        token: anonymousToken,
        spender: drainer,
        amount: 'unlimited',
      },
    ])
    expect(grant.warnings).toEqual(
      expect.arrayContaining(['unlimitedApproval', 'unknownContract'])
    )
    expect(grant.counterparty).toBe(drainer)
    expect(revoke.effects).toEqual([])
    expect(revoke.warnings).toEqual(['unknownContract'])
    expect(revoke.counterparty).toBe(drainer)
  })

  it('flags approve at half of maxUint256 as unlimited', async () => {
    rpc()

    const review = await reviewEvmRequest(approve(maxUint256 / 2n), owner)

    expect(review.effects).toMatchObject([{ amount: 'unlimited' }])
    expect(review.warnings).toEqual(['unlimitedApproval'])
  })

  it('shows the USDC debit of Pool.supply', async () => {
    rpc()

    const review = await reviewEvmRequest(supply(owner), owner)

    expect(review.status).toBe('ok')
    expect(review.effects).toEqual([
      { type: 'balance', token: usdc, delta: -20_000_000n },
    ])
    expect(review.warnings).toEqual([])
  })

  it('marks supply on behalf of another address as undetermined', async () => {
    rpc()

    const review = await reviewEvmRequest(supply(stranger), owner)

    expect(review.status).toBe('undetermined')
    expect(review.warnings).toContain('unknownContract')
    expect(review.undeterminedReason).not.toBeNull()
  })

  it('reports a reverting call as wouldFail', async () => {
    rpc({
      eth_call: () => {
        throw new RpcMockError(3, 'execution reverted', '0x')
      },
      eth_estimateGas: () => {
        throw new RpcMockError(3, 'execution reverted', '0x')
      },
    })

    const review = await reviewEvmRequest(approve(20_000_000n), owner)

    expect(review.status).toBe('wouldFail')
    expect(review.warnings).toContain('wouldFail')
  })

  it('warns when AVAX does not cover gas', async () => {
    rpc({ eth_getBalance: () => hexQuantity(gas * maxFeePerGas - 1n) })

    const review = await reviewEvmRequest(approve(20_000_000n), owner)

    expect(review.warnings).toContain('insufficientGas')
  })

  it('counts the sent value against the gas budget', async () => {
    rpc({ eth_getBalance: () => hexQuantity(10n ** 18n) })

    const review = await reviewEvmRequest(
      transaction(stranger, undefined, 10n ** 18n),
      owner
    )

    expect(review.effects).toEqual([
      {
        type: 'balance',
        token: TokenDictionary.avalanche.AVAX,
        delta: -(10n ** 18n),
      },
    ])
    expect(review.warnings).toEqual(['insufficientGas'])
    expect(review.counterparty).toBe(stranger)
  })

  it('accepts a plain AVAX transfer to an externally owned account', async () => {
    rpc()

    const review = await reviewEvmRequest(
      transaction(stranger, undefined, 10n ** 17n),
      owner
    )

    expect(review.status).toBe('ok')
    expect(review.warnings).toEqual([])
  })

  it('flags unknown contracts', async () => {
    rpc({ eth_getCode: () => '0x6080' })

    const plain = await reviewEvmRequest(
      transaction(stranger, undefined, 1n),
      owner
    )
    const withData = await reviewEvmRequest(
      transaction(stranger, '0xdeadbeef'),
      owner
    )

    expect(plain.warnings).toContain('unknownContract')
    expect(plain.status).toBe('undetermined')
    expect(withData.warnings).toContain('unknownContract')
    expect(withData.status).toBe('undetermined')
  })

  it('refuses to review on a wrong network', async () => {
    rpc({ eth_chainId: () => '0x1' })

    await expect(
      reviewEvmRequest(approve(20_000_000n), owner)
    ).rejects.toBeInstanceOf(ChainNotAllowedError)
  })

  it('throws ChainNotAllowedError for typed data on another chain', async () => {
    rpc()

    await expect(reviewEvmRequest(typedData(1), owner)).rejects.toBeInstanceOf(
      ChainNotAllowedError
    )
  })

  it('flags a typed data Permit', async () => {
    rpc()

    const review = await reviewEvmRequest(typedData(43114, 'Permit'), owner)

    expect(review.warnings).toContain('permitSignature')
    expect(review.effects).toEqual([
      { type: 'approval', token: usdc, spender: stranger, amount: 1_000_000n },
    ])
    expect(review.counterparty).toBe(dappSource.origin)
  })

  it('accepts plain typed data and personal_sign without effects', async () => {
    rpc()
    const personal = {
      kind: 'evm.personalSign',
      source: dappSource,
      message: '0x68656c6c6f',
    } satisfies SignRequest

    const typed = await reviewEvmRequest(typedData(43114), owner)
    const signed = await reviewEvmRequest(personal, owner)

    expect(typed).toMatchObject({ status: 'ok', effects: [], warnings: [] })
    expect(signed).toMatchObject({
      status: 'ok',
      effects: [],
      warnings: [],
      fee: null,
      counterparty: dappSource.origin,
    })
  })

  it('rejects Solana requests', async () => {
    await expect(
      reviewEvmRequest(
        { kind: 'solana.message', source, message: 'AQ==' },
        owner
      )
    ).rejects.toThrow()
  })
})
