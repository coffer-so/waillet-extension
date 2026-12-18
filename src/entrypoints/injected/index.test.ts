import { afterEach, describe, expect, it } from 'vitest'

import injected from './index'

const pageWindow = window as unknown as Record<string, unknown>

describe('injected entrypoint', () => {
  afterEach(() => {
    delete pageWindow.solana
    delete pageWindow.ethereum
    delete pageWindow.waillet
  })

  it('does not overwrite an existing window.solana', () => {
    const existing = { isPhantom: true }
    pageWindow.solana = existing
    injected.main()
    expect(pageWindow.solana).toBe(existing)
  })

  it('defines window.solana when absent', () => {
    injected.main()
    expect(pageWindow.solana).toMatchObject({ name: 'Waillet' })
  })
})

describe('injected EVM provider', () => {
  afterEach(() => {
    delete pageWindow.ethereum
    delete pageWindow.solana
    delete pageWindow.waillet
  })

  it('does not overwrite an existing window.ethereum', () => {
    const existing = { isMetaMask: true }
    pageWindow.ethereum = existing
    injected.main()
    expect(pageWindow.ethereum).toBe(existing)
  })

  it('defines window.ethereum when absent', () => {
    injected.main()
    expect(pageWindow.ethereum).toMatchObject({ isWaillet: true })
  })
})
