import { describe, expect, it, vi } from 'vitest'

import { announceEip6963 } from './eip6963'

type Announcement = {
  info: { uuid: string; name: string; icon: string; rdns: string }
  provider: unknown
}

describe('eip6963', () => {
  it('announces on start and on every requestProvider', () => {
    const provider = { request: vi.fn() }
    const announcements: Announcement[] = []
    const listener = (event: Event) => {
      announcements.push((event as CustomEvent<Announcement>).detail)
    }
    window.addEventListener('eip6963:announceProvider', listener)

    announceEip6963(provider)
    window.dispatchEvent(new Event('eip6963:requestProvider'))
    window.removeEventListener('eip6963:announceProvider', listener)

    expect(announcements).toHaveLength(2)
    const [first, second] = announcements
    expect(first?.provider).toBe(provider)
    expect(first?.info).toMatchObject({
      name: 'CWallet',
      rdns: 'so.coffer.cwallet',
    })
    expect(first?.info.icon).toMatch(/^data:image\/svg\+xml;base64,/)
    expect(first?.info.uuid).toMatch(/^[0-9a-f-]{36}$/)
    expect(second?.info).toEqual(first?.info)
    expect(Object.isFrozen(first)).toBe(true)
  })
})
