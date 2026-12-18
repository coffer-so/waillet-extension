import {
  encodeFunctionData,
  keccak256,
  parseTransaction,
  recoverMessageAddress,
  recoverTransactionAddress,
  recoverTypedDataAddress,
  TimeoutError,
} from 'viem'
import type { Hex, TransactionSerializedEIP1559 } from 'viem'

import { AvalancheAddresses } from '@/shared/constants/tokens'
import {
  ChainNotAllowedError,
  LockedError,
  StaleReviewError,
} from '@/shared/lib/errors'
import { session } from '@/shared/lib/session/client'
import type { EvmAddress } from '@/shared/types/chain'
import { REVIEW_TTL_MS } from '@/shared/types/review'
import type { SignRequest } from '@/shared/types/review'
import {
  createFakeKeys,
  fakeEvmRequest,
  TEST_ADDRESSES,
} from '@/test-utils/fakes'

import { avalancheAdapter } from './adapter'
import { setAvalancheTransport } from './client'
import { ERC20_ABI } from './constants'
import { createRpcMock, hexQuantity, RpcMockError } from './rpcMock'
import type { RpcHandler } from './rpcMock'
import type * as SignModule from './sign'

const builders = vi.hoisted(() => ({ aave: vi.fn(), transfer: vi.fn() }))
const signers = vi.hoisted(() => ({
  transaction: vi.fn(),
  personal: vi.fn(),
  typed: vi.fn(),
}))

vi.mock('./aave', () => ({ buildAaveAction: builders.aave }))
vi.mock('./transfer', () => ({ buildEvmTransfer: builders.transfer }))
vi.mock('./sign', async (importOriginal) => {
  const original = await importOriginal<typeof SignModule>()
  signers.transaction.mockImplementation(original.signEvmTransaction)
  signers.personal.mockImplementation(original.signEvmPersonalMessage)
  signers.typed.mockImplementation(original.signEvmTypedData)
  return {
    ...original,
    signEvmTransaction: signers.transaction,
    signEvmPersonalMessage: signers.personal,
    signEvmTypedData: signers.typed,
  }
})

const owner = TEST_ADDRESSES.avalanche
const stranger: EvmAddress = '0x1111111111111111111111111111111111111111'
const gwei = 10n ** 9n
const priorityFee = 1n * gwei
const gas = 50_000n
const source = { type: 'agent', chatSession: 'session' } as const
const dappSource = {
  type: 'dapp',
  origin: 'https://app.aave.com',
  requestId: 'r1',
} as const

const state = { nonce: 7, baseFee: 25n * gwei, chainId: '0xa86a' }

const block = () => ({
  number: '0x1',
  hash: `0x${'11'.repeat(32)}`,
  parentHash: `0x${'22'.repeat(32)}`,
  timestamp: '0x1',
  baseFeePerGas: hexQuantity(state.baseFee),
  gasLimit: '0x1c9c380',
  gasUsed: '0x0',
  transactions: [],
})

const rpc = (overrides: Record<string, RpcHandler> = {}) => {
  const sent: Hex[] = []
  const mock = createRpcMock({
    eth_chainId: () => state.chainId,
    eth_call: () => '0x',
    eth_estimateGas: () => hexQuantity(gas),
    eth_getBlockByNumber: block,
    eth_maxPriorityFeePerGas: () => hexQuantity(priorityFee),
    eth_getBalance: () => hexQuantity(10n ** 18n),
    eth_getTransactionCount: () => hexQuantity(state.nonce),
    eth_getCode: () => '0x',
    eth_sendRawTransaction: (params) => {
      const raw = params[0] as Hex
      sent.push(raw)
      return keccak256(raw)
    },
    ...overrides,
  })
  setAvalancheTransport(mock.transport)
  return { ...mock, sent }
}

const approveRequest = (): SignRequest => ({
  kind: 'evm.transaction',
  source,
  transaction: {
    to: AvalancheAddresses.USDC,
    data: encodeFunctionData({
      abi: ERC20_ABI,
      functionName: 'approve',
      args: [AvalancheAddresses.aavePool, 20_000_000n],
    }),
  },
})

const typedData = {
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
  },
  primaryType: 'Permit',
  domain: {
    name: 'USD Coin',
    version: '2',
    chainId: '0xa86a',
    verifyingContract: AvalancheAddresses.USDC,
  },
  message: {
    owner,
    spender: stranger,
    value: '1000000',
    nonce: '0',
    deadline: '9999999999',
  },
} as const

beforeEach(() => {
  state.nonce = 7
  state.baseFee = 25n * gwei
  state.chainId = '0xa86a'
  vi.spyOn(session, 'get').mockImplementation(async () =>
    crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'decrypt',
    ])
  )
  signers.transaction.mockClear()
  signers.personal.mockClear()
  signers.typed.mockClear()
})

const lockSession = () => {
  vi.spyOn(session, 'get').mockResolvedValue(null)
}

afterEach(() => {
  setAvalancheTransport(null)
  vi.restoreAllMocks()
})

describe('avalancheAdapter.execute', () => {
  it('signs an EIP-1559 transaction for chain 43114 with the reviewed nonce and gas', async () => {
    const { sent } = rpc()
    const request = approveRequest()
    const review = await avalancheAdapter.review(request, owner)

    const result = await avalancheAdapter.execute(request, createFakeKeys())

    expect(sent).toHaveLength(1)
    const raw = sent[0] as TransactionSerializedEIP1559
    const parsed = parseTransaction(raw)
    expect(parsed).toMatchObject({
      type: 'eip1559',
      chainId: 43114,
      nonce: 7,
      gas,
      maxFeePerGas: (state.baseFee * 12n) / 10n + priorityFee,
      maxPriorityFeePerGas: priorityFee,
      to: AvalancheAddresses.USDC.toLowerCase(),
    })
    expect(review.fee?.raw).toBe(gas * (parsed.maxFeePerGas ?? 0n))
    expect(
      await recoverTransactionAddress({ serializedTransaction: raw })
    ).toBe(owner)
    expect(result).toEqual({ kind: 'evm.submitted', hash: keccak256(raw) })
  })

  it('throws StaleReviewError when the pending nonce moved since review', async () => {
    const { sent } = rpc()
    const request = approveRequest()
    await avalancheAdapter.review(request, owner)
    state.nonce = 8

    await expect(
      avalancheAdapter.execute(request, createFakeKeys())
    ).rejects.toBeInstanceOf(StaleReviewError)
    expect(sent).toHaveLength(0)
  })

  it('throws StaleReviewError when the fee rose above the reviewed fee', async () => {
    const { sent } = rpc()
    const request = approveRequest()
    await avalancheAdapter.review(request, owner)
    state.baseFee = 40n * gwei

    await expect(
      avalancheAdapter.execute(request, createFakeKeys())
    ).rejects.toBeInstanceOf(StaleReviewError)
    expect(sent).toHaveLength(0)
  })

  it('signs with the reviewed fee when the fee went down', async () => {
    const { sent } = rpc()
    const request = approveRequest()
    await avalancheAdapter.review(request, owner)
    state.baseFee = 10n * gwei

    await avalancheAdapter.execute(request, createFakeKeys())

    const parsed = parseTransaction(sent[0] as TransactionSerializedEIP1559)
    expect(parsed.maxFeePerGas).toBe((25n * gwei * 12n) / 10n + priorityFee)
  })

  it('throws StaleReviewError for a request that was not reviewed', async () => {
    rpc()
    const request = approveRequest()
    await avalancheAdapter.review(request, owner)

    await expect(
      avalancheAdapter.execute({ ...request }, createFakeKeys())
    ).rejects.toBeInstanceOf(StaleReviewError)
  })

  it('throws StaleReviewError for a review older than the TTL', async () => {
    rpc()
    const request = approveRequest()
    const review = await avalancheAdapter.review(request, owner)
    vi.spyOn(Date, 'now').mockReturnValue(review.reviewedAt + REVIEW_TTL_MS + 1)

    await expect(
      avalancheAdapter.execute(request, createFakeKeys())
    ).rejects.toBeInstanceOf(StaleReviewError)
  })

  it('executes a review only once', async () => {
    const { sent } = rpc()
    const request = approveRequest()
    await avalancheAdapter.review(request, owner)
    await avalancheAdapter.execute(request, createFakeKeys())

    await expect(
      avalancheAdapter.execute(request, createFakeKeys())
    ).rejects.toBeInstanceOf(StaleReviewError)
    expect(sent).toHaveLength(1)
  })

  it('drops an earlier review when a re-review would fail', async () => {
    const reverting = { value: false }
    const { sent } = rpc({
      eth_call: () => {
        if (reverting.value)
          throw new RpcMockError(3, 'execution reverted', '0x')
        return '0x'
      },
    })
    const request = approveRequest()
    await avalancheAdapter.review(request, owner)
    reverting.value = true
    const review = await avalancheAdapter.review(request, owner)

    expect(review.status).toBe('wouldFail')
    await expect(
      avalancheAdapter.execute(request, createFakeKeys())
    ).rejects.toBeInstanceOf(StaleReviewError)
    expect(sent).toHaveLength(0)
  })

  it('throws StaleReviewError when the keys belong to another account', async () => {
    rpc()
    const request = approveRequest()
    await avalancheAdapter.review(request, stranger)

    await expect(
      avalancheAdapter.execute(request, createFakeKeys())
    ).rejects.toBeInstanceOf(StaleReviewError)
  })

  it('refuses to sign when the RPC is not on Avalanche C-Chain', async () => {
    const { sent } = rpc()
    const request = approveRequest()
    await avalancheAdapter.review(request, owner)
    state.chainId = '0x1'

    await expect(
      avalancheAdapter.execute(request, createFakeKeys())
    ).rejects.toBeInstanceOf(ChainNotAllowedError)
    expect(sent).toHaveLength(0)
  })

  it('refuses to sign a transaction when the session locks during the RPC wait', async () => {
    const lock = { armed: false }
    const { sent } = rpc({
      eth_getTransactionCount: () => {
        if (lock.armed) lockSession()
        return hexQuantity(state.nonce)
      },
    })
    const request = approveRequest()
    await avalancheAdapter.review(request, owner)
    lock.armed = true

    await expect(
      avalancheAdapter.execute(request, createFakeKeys())
    ).rejects.toBeInstanceOf(LockedError)
    expect(signers.transaction).not.toHaveBeenCalled()
    expect(sent).toHaveLength(0)
  })

  it('refuses to sign messages once the session has locked', async () => {
    rpc()
    const personal: SignRequest = {
      kind: 'evm.personalSign',
      source: dappSource,
      message: '0x68656c6c6f',
    }
    const typed: SignRequest = {
      kind: 'evm.typedData',
      source: dappSource,
      typedData: JSON.stringify(typedData),
    }
    await avalancheAdapter.review(personal, owner)
    await avalancheAdapter.review(typed, owner)
    lockSession()

    await expect(
      avalancheAdapter.execute(personal, createFakeKeys())
    ).rejects.toBeInstanceOf(LockedError)
    await expect(
      avalancheAdapter.execute(typed, createFakeKeys())
    ).rejects.toBeInstanceOf(LockedError)
    expect(signers.personal).not.toHaveBeenCalled()
    expect(signers.typed).not.toHaveBeenCalled()
  })

  it('returns the original hash when sending times out', async () => {
    const sent: Hex[] = []
    rpc({
      eth_sendRawTransaction: (params) => {
        sent.push(params[0] as Hex)
        throw new TimeoutError({ body: {}, url: 'https://rpc.test' })
      },
    })
    const request = approveRequest()
    await avalancheAdapter.review(request, owner)

    const result = await avalancheAdapter.execute(request, createFakeKeys())

    expect(sent).toHaveLength(1)
    expect(result).toEqual({
      kind: 'evm.submitted',
      hash: keccak256(sent[0] as Hex),
    })
  })

  it('surfaces an explicit rejection from the node', async () => {
    rpc({
      eth_sendRawTransaction: () => {
        throw new RpcMockError(-32000, 'insufficient funds for gas')
      },
    })
    const request = approveRequest()
    await avalancheAdapter.review(request, owner)

    await expect(
      avalancheAdapter.execute(request, createFakeKeys())
    ).rejects.toThrow()
  })

  it('signs personal_sign so that it recovers to the owner', async () => {
    rpc()
    const message: Hex = '0x68656c6c6f'
    const request: SignRequest = {
      kind: 'evm.personalSign',
      source: dappSource,
      message,
    }
    await avalancheAdapter.review(request, owner)

    const result = await avalancheAdapter.execute(request, createFakeKeys())

    expect(result.kind).toBe('signature')
    const signature = (result as { signature: Hex }).signature
    expect(signature).toMatch(/^0x[0-9a-f]{130}$/)
    expect(
      await recoverMessageAddress({ message: { raw: message }, signature })
    ).toBe(owner)
  })

  it('signs typed data so that it recovers to the owner', async () => {
    rpc()
    const request: SignRequest = {
      kind: 'evm.typedData',
      source: dappSource,
      typedData: JSON.stringify(typedData),
    }
    await avalancheAdapter.review(request, owner)

    const result = await avalancheAdapter.execute(request, createFakeKeys())

    const signature = (result as { signature: Hex }).signature
    expect(
      await recoverTypedDataAddress({
        domain: { ...typedData.domain, chainId: 43114n },
        types: typedData.types,
        primaryType: 'Permit',
        message: {
          owner,
          spender: stranger,
          value: 1_000_000n,
          nonce: 0n,
          deadline: 9_999_999_999n,
        },
        signature,
      })
    ).toBe(owner)
  })
})

describe('avalancheAdapter', () => {
  beforeEach(() => {
    builders.aave.mockReset()
    builders.transfer.mockReset()
  })

  it('builds Aave supply and withdraw actions', async () => {
    const built = [fakeEvmRequest]
    builders.aave.mockResolvedValue(built)
    const supply = {
      family: 'avalanche',
      op: 'aaveSupply',
      amount: '20',
      token: 'USDC',
    } as const
    const withdraw = { ...supply, op: 'aaveWithdraw' } as const

    expect(await avalancheAdapter.buildAction(supply, owner)).toBe(built)
    expect(await avalancheAdapter.buildAction(withdraw, owner)).toBe(built)
    expect(builders.aave.mock.calls).toEqual([
      [supply, owner],
      [withdraw, owner],
    ])
    expect(builders.transfer).not.toHaveBeenCalled()
  })

  it('builds transfers', async () => {
    const built = [fakeEvmRequest]
    builders.transfer.mockResolvedValue(built)
    const transfer = {
      family: 'avalanche',
      op: 'transfer',
      amount: '1',
      token: 'AVAX',
      to: stranger,
    } as const

    expect(await avalancheAdapter.buildAction(transfer, owner)).toBe(built)
    expect(builders.transfer).toHaveBeenCalledWith(transfer, owner)
    expect(builders.aave).not.toHaveBeenCalled()
  })

  it('refuses other action families', async () => {
    await expect(
      avalancheAdapter.buildAction(
        {
          family: 'coffer',
          op: 'swap',
          amount: '1',
          tokenIn: 'SOL',
          tokenOut: 'USDC',
          slippageBps: 50,
        },
        owner
      )
    ).rejects.toThrow('Unsupported action')
  })

  it('treats a produced signature as confirmed', async () => {
    expect(
      await avalancheAdapter.confirm({ kind: 'signature', signature: '0x' })
    ).toBe('confirmed')
  })
})
