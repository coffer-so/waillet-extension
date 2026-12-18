import { describe, expect, it } from 'vitest'

import { createCooldown } from './cooldown'

describe('cooldown', () => {
  it('blocks the origin and tab for 30 s', () => {
    let clock = 0
    const cooldown = createCooldown(() => clock)
    cooldown.start('https://a.example', 1)

    expect(cooldown.isActive('https://a.example', 1)).toBe(true)
    expect(cooldown.isActive('https://a.example', 2)).toBe(false)
    expect(cooldown.isActive('https://b.example', 1)).toBe(false)

    clock = 29_999
    expect(cooldown.isActive('https://a.example', 1)).toBe(true)
    clock = 30_000
    expect(cooldown.isActive('https://a.example', 1)).toBe(false)
  })
})
