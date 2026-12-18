import { useEffect } from 'react'

import { act, render, screen } from '@testing-library/react'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { StorageKeys } from '@/shared/lib/messaging/storageKeys'

import { NetworkProvider } from './NetworkProvider'
import { useNetwork } from './useNetwork'
import type { ChainChangeListener, NetworkContextValue } from './useNetwork'

const holder: { current: NetworkContextValue | null } = { current: null }

const Probe = (props: { listener?: ChainChangeListener }) => {
  const { listener } = props
  const value = useNetwork()
  const { onChainChange } = value
  useEffect(() => {
    holder.current = value
  })
  useEffect(
    () => (listener ? onChainChange(listener) : undefined),
    [listener, onChainChange]
  )
  return <p data-testid="chain">{value.activeChain}</p>
}

const api = () => {
  if (!holder.current) throw new Error('network not rendered')
  return holder.current
}

describe('NetworkProvider', () => {
  beforeEach(() => {
    holder.current = null
  })

  it('defaults to solana', async () => {
    render(
      <NetworkProvider>
        <Probe />
      </NetworkProvider>
    )
    expect(await screen.findByText('solana')).toBeInTheDocument()
  })

  it('restores the persisted chain', async () => {
    await fakeBrowser.storage.local.set({
      [StorageKeys.activeChain]: 'avalanche',
    })
    render(
      <NetworkProvider>
        <Probe />
      </NetworkProvider>
    )
    expect(await screen.findByText('avalanche')).toBeInTheDocument()
  })

  it('setActiveChain writes storage and notifies subscribers', async () => {
    const listener = vi.fn()
    render(
      <NetworkProvider>
        <Probe listener={listener} />
      </NetworkProvider>
    )
    await screen.findByText('solana')
    await act(() => api().setActiveChain('avalanche'))
    const stored = await fakeBrowser.storage.local.get(StorageKeys.activeChain)
    expect(stored[StorageKeys.activeChain]).toBe('avalanche')
    expect(listener).toHaveBeenCalledOnce()
    expect(listener).toHaveBeenCalledWith('avalanche')
    expect(screen.getByTestId('chain')).toHaveTextContent('avalanche')
  })

  it('does not notify when the chain stays the same', async () => {
    const listener = vi.fn()
    render(
      <NetworkProvider>
        <Probe listener={listener} />
      </NetworkProvider>
    )
    await screen.findByText('solana')
    await act(() => api().setActiveChain('solana'))
    expect(listener).not.toHaveBeenCalled()
  })

  it('stops notifying after unsubscribe', async () => {
    const listener = vi.fn()
    render(
      <NetworkProvider>
        <Probe />
      </NetworkProvider>
    )
    await screen.findByText('solana')
    const unsubscribe = api().onChainChange(listener)
    unsubscribe()
    await act(() => api().setActiveChain('avalanche'))
    expect(listener).not.toHaveBeenCalled()
  })

  it('follows a chain change written by another context', async () => {
    const listener = vi.fn()
    render(
      <NetworkProvider>
        <Probe listener={listener} />
      </NetworkProvider>
    )
    await screen.findByText('solana')
    await act(() =>
      fakeBrowser.storage.local.set({ [StorageKeys.activeChain]: 'avalanche' })
    )
    expect(await screen.findByText('avalanche')).toBeInTheDocument()
    expect(listener).toHaveBeenCalledWith('avalanche')
  })
})
