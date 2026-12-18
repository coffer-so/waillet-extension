import { describe, expect, it } from 'vitest'
import { browser } from 'wxt/browser'

import { StorageKeys } from '@/shared/lib/messaging/storageKeys'

import { grants } from './grants'

const grant = {
  chain: 'solana' as const,
  origin: 'https://a.example',
  address: 'addr',
  grantedAt: 1,
}

describe('grants', () => {
  it('saves, finds, replaces and removes grants by chain and origin', async () => {
    await grants.save(grant)
    await grants.save({ ...grant, chain: 'avalanche', address: '0x1' })
    await grants.save({ ...grant, address: 'next', grantedAt: 2 })

    expect(await grants.find('solana', grant.origin)).toEqual({
      ...grant,
      address: 'next',
      grantedAt: 2,
    })
    expect(await grants.list()).toHaveLength(2)

    await grants.remove('solana', grant.origin)
    expect(await grants.find('solana', grant.origin)).toBeNull()
    expect(await grants.list()).toHaveLength(1)

    await grants.clear()
    expect(await grants.list()).toEqual([])
  })

  it('drops malformed stored entries', async () => {
    await browser.storage.local.set({
      [StorageKeys.grants]: [grant, { origin: 'x' }, 'junk'],
    })
    expect(await grants.list()).toEqual([grant])
  })
})
