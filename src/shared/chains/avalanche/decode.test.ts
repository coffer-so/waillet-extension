import { encodeFunctionData } from 'viem'

import { AvalancheAddresses, TokenDictionary } from '@/shared/constants/tokens'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { AAVE_POOL_ABI, ERC20_ABI } from './constants'
import { decodeCall } from './decode'

const owner = TEST_ADDRESSES.avalanche

describe('decodeCall', () => {
  it('decodes an ERC-20 approve on a known token', () => {
    const data = encodeFunctionData({
      abi: ERC20_ABI,
      functionName: 'approve',
      args: [AvalancheAddresses.aavePool, 20_000_000n],
    })

    expect(decodeCall(AvalancheAddresses.USDC, data)).toEqual({
      kind: 'erc20.approve',
      token: TokenDictionary.avalanche.USDC,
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
      token: TokenDictionary.avalanche.WAVAX,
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

  it('returns null for unknown contracts and unknown functions', () => {
    const approve = encodeFunctionData({
      abi: ERC20_ABI,
      functionName: 'approve',
      args: [owner, 1n],
    })

    expect(decodeCall(owner, approve)).toBeNull()
    expect(decodeCall(AvalancheAddresses.aavePool, approve)).toBeNull()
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
  })
})
