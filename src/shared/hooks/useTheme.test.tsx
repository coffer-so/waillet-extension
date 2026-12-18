import { act, renderHook, waitFor } from '@testing-library/react'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { StorageKeys } from '@/shared/lib/messaging/storageKeys'

import { useTheme } from './useTheme'

const mockSystemTheme = (dark: boolean) => {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: dark && query === '(prefers-color-scheme: dark)',
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
}

describe('useTheme', () => {
  beforeEach(() => {
    localStorage.clear()
    delete document.documentElement.dataset.theme
  })

  it('follows a dark system preference when nothing is stored', async () => {
    mockSystemTheme(true)
    const { result } = renderHook(() => useTheme())
    expect(result.current.theme).toBe('dark')
    await waitFor(() =>
      expect(document.documentElement.dataset.theme).toBe('dark')
    )
  })

  it('uses the stored theme over the system preference', async () => {
    mockSystemTheme(true)
    await fakeBrowser.storage.local.set({ [StorageKeys.theme]: 'light' })
    const { result } = renderHook(() => useTheme())
    await waitFor(() => expect(result.current.theme).toBe('light'))
  })

  it('setTheme writes storage, mirrors localStorage and sets the html attribute', async () => {
    mockSystemTheme(true)
    const { result } = renderHook(() => useTheme())
    act(() => result.current.setTheme('light'))
    expect(result.current.theme).toBe('light')
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(localStorage.getItem('waillet-theme')).toBe('light')
    await waitFor(async () => {
      const stored = await fakeBrowser.storage.local.get(StorageKeys.theme)
      expect(stored[StorageKeys.theme]).toBe('light')
    })
  })
})
