import { encodeFunctionData } from 'viem'

import { AvalancheAddresses } from '@/shared/constants/tokens'
import type { EvmAddress } from '@/shared/types/chain'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { AAVE_POOL_ABI, ERC20_ABI, NFT_ABI } from './constants'
import { decodeCall } from './decode'

const owner = TEST_ADDRESSES.avalanche
const token: EvmAddress = '0x2222222222222222222222222222222222222222'
const drainer: EvmAddress = '0x3333333333333333333333333333333333333333'

describe('decodeCall', () => {
  it('decodes an ERC-20 approve on a known token', () => {
    const data = encodeFunctionData({
      abi: ERC20_ABI,
      functionName: 'approve',
      args: [AvalancheAddresses.aavePool, 20_000_000n],
    })

    expect(decodeCall(AvalancheAddresses.USDC, data)).toEqual({
      kind: 'erc20.approve',
      contract: AvalancheAddresses.USDC,
      spender: AvalancheAddresses.aavePool,
      amount: 20_000_000n,
    })
  })

  it('decodes an ERC-20 transfer regardless of address case', () => {
    const data = encodeFunctionData({
      abi: ERC20_ABI,
      functionName: 'transfer',
      args: [owner, 5n],
    })

    expect(
      decodeCall(AvalancheAddresses.WAVAX.toLowerCase() as `0x${string}`, data)
    ).toEqual({
      kind: 'erc20.transfer',
      contract: AvalancheAddresses.WAVAX,
      to: owner,
      amount: 5n,
    })
  })

  it('decodes Aave Pool supply and withdraw', () => {
    const supply = encodeFunctionData({
      abi: AAVE_POOL_ABI,
      functionName: 'supply',
      args: [AvalancheAddresses.USDC, 20_000_000n, owner, 0],
    })
    const withdraw = encodeFunctionData({
      abi: AAVE_POOL_ABI,
      functionName: 'withdraw',
      args: [AvalancheAddresses.USDC, 5_000_000n, owner],
    })

    expect(decodeCall(AvalancheAddresses.aavePool, supply)).toEqual({
      kind: 'aave.supply',
      asset: AvalancheAddresses.USDC,
      amount: 20_000_000n,
      onBehalfOf: owner,
      referralCode: 0,
    })
    expect(decodeCall(AvalancheAddresses.aavePool, withdraw)).toEqual({
      kind: 'aave.withdraw',
      asset: AvalancheAddresses.USDC,
      amount: 5_000_000n,
      to: owner,
    })
  })

  it('decodes standard token calls on a contract outside the pinned list', () => {
    const approve = encodeFunctionData({
      abi: ERC20_ABI,
      functionName: 'approve',
      args: [drainer, 1n],
    })
    const increase = encodeFunctionData({
      abi: ERC20_ABI,
      functionName: 'increaseAllowance',
      args: [drainer, 2n],
    })
    const transfer = encodeFunctionData({
      abi: ERC20_ABI,
      functionName: 'transfer',
      args: [drainer, 3n],
    })
    const transferFrom = encodeFunctionData({
      abi: ERC20_ABI,
      functionName: 'transferFrom',
      args: [owner, drainer, 4n],
    })
    const approveAll = encodeFunctionData({
      abi: NFT_ABI,
      functionName: 'setApprovalForAll',
      args: [drainer, true],
    })

    expect(decodeCall(token, approve)).toEqual({
      kind: 'erc20.approve',
      contract: token,
      spender: drainer,
      amount: 1n,
    })
    expect(decodeCall(token, increase)).toEqual({
      kind: 'erc20.approve',
      contract: token,
      spender: drainer,
      amount: 2n,
    })
    expect(decodeCall(token, transfer)).toEqual({
      kind: 'erc20.transfer',
      contract: token,
      to: drainer,
      amount: 3n,
    })
    expect(decodeCall(token, transferFrom)).toEqual({
      kind: 'erc20.transferFrom',
      contract: token,
      from: owner,
      to: drainer,
      amount: 4n,
    })
    expect(decodeCall(token, approveAll)).toEqual({
      kind: 'nft.setApprovalForAll',
      contract: token,
      operator: drainer,
      approved: true,
    })
  })

  it('returns null for unknown functions', () => {
    const approve = encodeFunctionData({
      abi: ERC20_ABI,
      functionName: 'approve',
      args: [owner, 1n],
    })

    expect(decodeCall(AvalancheAddresses.aavePool, approve)).toBeNull()
    expect(decodeCall(token, '0xdeadbeef')).toBeNull()
    expect(decodeCall(AvalancheAddresses.USDC, '0xdeadbeef')).toBeNull()
    expect(
      decodeCall(
        AvalancheAddresses.USDC,
        encodeFunctionData({
          abi: ERC20_ABI,
          functionName: 'balanceOf',
          args: [owner],
        })
      )
    ).toBeNull()
    expect(
      decodeCall(
        token,
        encodeFunctionData({ abi: ERC20_ABI, functionName: 'symbol' })
      )
    ).toBeNull()
  })
})
