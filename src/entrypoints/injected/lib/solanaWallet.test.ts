import type { WindowAppReadyEventAPI, Wallet } from '@wallet-standard/base'
import bs58 from 'bs58'
import { describe, expect, it, vi } from 'vitest'

import { RpcError } from '@/shared/lib/messaging/protocol'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import type { Bridge } from './bridge'
import { registerWallet } from './registerWallet'
import { createSolanaWallet } from './solanaWallet'

type Features = Record<string, Record<string, (...args: never[]) => unknown>>

const createFakeBridge = (
  reply: (method: string, params: unknown) => unknown
) => {
  const bridge: Bridge = {
    request: vi.fn(async (_chain, method, params) => reply(method, params)),
    onEvent: vi.fn(() => () => {}),
  }
  return bridge
}

const connectReply = (method: string) =>
  method === 'connect' ? { accounts: [TEST_ADDRESSES.solana] } : null

const featuresOf = (wallet: Wallet) => wallet.features as Features

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))

describe('solanaWallet', () => {
  it('registers through the Wallet Standard handshake', () => {
    const wallet = createSolanaWallet(createFakeBridge(connectReply))
    const registered: Wallet[] = []
    const api: WindowAppReadyEventAPI = {
      register: (next) => {
        registered.push(next)
        return () => {}
      },
    }
    const listener = (event: Event) => {
      ;(event as CustomEvent<(api: WindowAppReadyEventAPI) => void>).detail(api)
    }
    window.addEventListener('wallet-standard:register-wallet', listener)
    registerWallet(wallet)
    window.removeEventListener('wallet-standard:register-wallet', listener)
    window.dispatchEvent(
      new CustomEvent('wallet-standard:app-ready', { detail: api })
    )

    expect(registered).toHaveLength(2)
    const [first] = registered
    expect(first?.name).toBe('CWallet')
    expect(first?.chains).toEqual(['solana:mainnet'])
    expect(first?.icon).toMatch(/^data:image\/svg\+xml;base64,/)
    expect(Object.keys(first?.features ?? {}).sort()).toEqual(
      [
        'standard:connect',
        'standard:disconnect',
        'standard:events',
        'solana:signIn',
        'solana:signMessage',
        'solana:signTransaction',
        'solana:signAndSendTransaction',
      ].sort()
    )
  })

  it('resolves connect with accounts from the bridge reply', async () => {
    const bridge = createFakeBridge(connectReply)
    const wallet = createSolanaWallet(bridge)
    const change = vi.fn()
    featuresOf(wallet)['standard:events']?.on?.(
      'change' as never,
      change as never
    )

    const output = (await featuresOf(wallet)['standard:connect']?.connect?.(
      {} as never
    )) as { accounts: Wallet['accounts'] }

    expect(bridge.request).toHaveBeenCalledWith('solana', 'connect', {})
    expect(output.accounts).toHaveLength(1)
    expect(output.accounts[0]?.address).toBe(TEST_ADDRESSES.solana)
    expect(Array.from(output.accounts[0]?.publicKey ?? [])).toEqual(
      Array.from(bs58.decode(TEST_ADDRESSES.solana))
    )
    expect(wallet.accounts).toEqual(output.accounts)
    expect(change).toHaveBeenCalledWith({ accounts: output.accounts })
  })

  it('rejects with the bridge error code', async () => {
    const bridge: Bridge = {
      request: vi.fn(async () => {
        throw Object.assign(new Error(RpcError.userRejected.message), {
          code: RpcError.userRejected.code,
        })
      }),
      onEvent: vi.fn(() => () => {}),
    }
    const wallet = createSolanaWallet(bridge)

    await expect(
      featuresOf(wallet)['standard:connect']?.connect?.({} as never)
    ).rejects.toMatchObject({ code: 4001 })
  })

  it('converts transaction bytes to base64 and back', async () => {
    const signed = new Uint8Array([9, 8, 7])
    const bridge = createFakeBridge((method) => {
      if (method === 'signTransaction') {
        return { signedTransaction: toBase64(signed) }
      }
      return connectReply(method)
    })
    const wallet = createSolanaWallet(bridge)
    await featuresOf(wallet)['standard:connect']?.connect?.({} as never)
    const [account] = wallet.accounts

    const outputs = (await featuresOf(wallet)[
      'solana:signTransaction'
    ]?.signTransaction?.({
      account,
      transaction: new Uint8Array([1, 2, 3]),
      chain: 'solana:mainnet',
    } as never)) as { signedTransaction: Uint8Array }[]

    expect(bridge.request).toHaveBeenLastCalledWith(
      'solana',
      'signTransaction',
      { transaction: toBase64(new Uint8Array([1, 2, 3])) }
    )
    expect(Array.from(outputs[0]?.signedTransaction ?? [])).toEqual([9, 8, 7])
  })

  it('decodes the base58 signature of signAndSendTransaction', async () => {
    const signature = new Uint8Array(64).fill(7)
    const bridge = createFakeBridge((method) => {
      if (method === 'signAndSendTransaction') {
        return { signature: bs58.encode(signature) }
      }
      return connectReply(method)
    })
    const wallet = createSolanaWallet(bridge)
    await featuresOf(wallet)['standard:connect']?.connect?.({} as never)
    const [account] = wallet.accounts

    const outputs = (await featuresOf(wallet)[
      'solana:signAndSendTransaction'
    ]?.signAndSendTransaction?.({
      account,
      transaction: new Uint8Array([1]),
      chain: 'solana:mainnet',
    } as never)) as { signature: Uint8Array }[]

    expect(Array.from(outputs[0]?.signature ?? [])).toEqual(
      Array.from(signature)
    )
  })

  it('refuses a chain other than solana:mainnet', async () => {
    const wallet = createSolanaWallet(createFakeBridge(connectReply))
    await featuresOf(wallet)['standard:connect']?.connect?.({} as never)
    const [account] = wallet.accounts

    await expect(
      featuresOf(wallet)[
        'solana:signAndSendTransaction'
      ]?.signAndSendTransaction?.({
        account,
        transaction: new Uint8Array([1]),
        chain: 'solana:devnet',
      } as never)
    ).rejects.toMatchObject({ code: RpcError.chainNotAllowed.code })
  })

  it('clears accounts on a disconnect event', async () => {
    let emit: (event: unknown) => void = () => {}
    const bridge: Bridge = {
      request: vi.fn(async (_chain, method) => connectReply(method)),
      onEvent: vi.fn((listener) => {
        emit = listener as (event: unknown) => void
        return () => {}
      }),
    }
    const wallet = createSolanaWallet(bridge)
    await featuresOf(wallet)['standard:connect']?.connect?.({} as never)
    const change = vi.fn()
    featuresOf(wallet)['standard:events']?.on?.(
      'change' as never,
      change as never
    )

    emit({ event: 'disconnect', chain: 'solana', data: null })

    expect(wallet.accounts).toEqual([])
    expect(change).toHaveBeenCalledWith({ accounts: [] })
  })
})
