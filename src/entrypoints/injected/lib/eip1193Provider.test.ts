import { describe, expect, it, vi } from 'vitest'

import { RpcError } from '@/shared/lib/messaging/protocol'
import type { DappEvent } from '@/shared/types/dapp'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import type { Bridge } from './bridge'
import { createEip1193Provider } from './eip1193Provider'

const createFakeBridge = (reply: unknown = null) => {
  let emit: (event: DappEvent) => void = () => {}
  const bridge: Bridge = {
    request: vi.fn(async () => reply),
    onEvent: vi.fn((listener) => {
      emit = listener
      return () => {}
    }),
  }
  return { bridge, emit: (event: DappEvent) => emit(event) }
}

describe('eip1193Provider', () => {
  it('answers eth_chainId locally', async () => {
    const { bridge } = createFakeBridge()
    const provider = createEip1193Provider(bridge)
    await expect(provider.request({ method: 'eth_chainId' })).resolves.toBe(
      '0xa86a'
    )
    expect(bridge.request).not.toHaveBeenCalled()
  })

  it('switches only to Avalanche', async () => {
    const { bridge } = createFakeBridge()
    const provider = createEip1193Provider(bridge)
    await expect(
      provider.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: '0x1' }],
      })
    ).rejects.toMatchObject({ code: 4902 })
    await expect(
      provider.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: '0xa86a' }],
      })
    ).resolves.toBeNull()
  })

  it.each(['eth_sign', 'wallet_addEthereumChain', 'eth_getBalance'])(
    'refuses %s with 4200',
    async (method) => {
      const { bridge } = createFakeBridge()
      const provider = createEip1193Provider(bridge)
      await expect(provider.request({ method })).rejects.toMatchObject({
        code: 4200,
        message: RpcError.unsupported.message,
      })
      expect(bridge.request).not.toHaveBeenCalled()
    }
  )

  it('forwards signing methods with their params unchanged', async () => {
    const { bridge } = createFakeBridge('0xsig')
    const provider = createEip1193Provider(bridge)
    const params = ['0x68656c6c6f', TEST_ADDRESSES.avalanche]
    await expect(
      provider.request({ method: 'personal_sign', params })
    ).resolves.toBe('0xsig')
    expect(bridge.request).toHaveBeenCalledWith(
      'avalanche',
      'personal_sign',
      params
    )
  })

  it('emits connect and accountsChanged after eth_requestAccounts', async () => {
    const { bridge } = createFakeBridge([TEST_ADDRESSES.avalanche])
    const provider = createEip1193Provider(bridge)
    const connect = vi.fn()
    const accountsChanged = vi.fn()
    provider.on('connect', connect)
    provider.on('accountsChanged', accountsChanged)

    await expect(
      provider.request({ method: 'eth_requestAccounts' })
    ).resolves.toEqual([TEST_ADDRESSES.avalanche])

    expect(connect).toHaveBeenCalledWith({ chainId: '0xa86a' })
    expect(accountsChanged).toHaveBeenCalledWith([TEST_ADDRESSES.avalanche])
  })

  it('fires accountsChanged after a bridge event and supports removeListener', async () => {
    const { bridge, emit } = createFakeBridge([TEST_ADDRESSES.avalanche])
    const provider = createEip1193Provider(bridge)
    await provider.request({ method: 'eth_requestAccounts' })
    const listener = vi.fn()
    provider.on('accountsChanged', listener)

    emit({ event: 'accountsChanged', chain: 'avalanche', data: [] })
    emit({ event: 'accountsChanged', chain: 'solana', data: ['ignored'] })

    expect(listener).toHaveBeenCalledExactlyOnceWith([])
    provider.removeListener('accountsChanged', listener)
    emit({
      event: 'accountsChanged',
      chain: 'avalanche',
      data: [TEST_ADDRESSES.avalanche],
    })
    expect(listener).toHaveBeenCalledTimes(1)
  })
})
