import { act, renderHook } from '@testing-library/react'

import { useClipboard } from './useClipboard'

describe('useClipboard', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('copies text and resets copied after a delay', async () => {
    vi.useFakeTimers()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })
    const { result } = renderHook(() => useClipboard())

    await act(() => result.current.copy('hello'))
    expect(writeText).toHaveBeenCalledWith('hello')
    expect(result.current.copied).toBe(true)

    act(() => {
      vi.advanceTimersByTime(2000)
    })
    expect(result.current.copied).toBe(false)
  })
})
