import { createSessionStash } from './sessionStash'

const KEY = [1, 2, 3, 4]

const setup = () => {
  let time = 0
  const clock = {
    set: (value: number) => {
      time = value
    },
  }
  const stash = createSessionStash(() => time)
  return { stash, clock }
}

describe('createSessionStash', () => {
  it('returns null before a key is set', () => {
    const { stash } = setup()
    expect(stash.handle({ op: 'get' })).toEqual({ key: null })
  })

  it('returns the key up to 60 000 ms and null at 60 001 ms', () => {
    const { stash, clock } = setup()
    expect(stash.handle({ op: 'set', key: KEY })).toEqual({ key: null })
    clock.set(60_000)
    expect(stash.handle({ op: 'get' })).toEqual({ key: KEY })
    clock.set(60_001)
    expect(stash.handle({ op: 'get' })).toEqual({ key: null })
    clock.set(0)
    expect(stash.handle({ op: 'get' })).toEqual({ key: null })
  })

  it('does not extend the window on get', () => {
    const { stash, clock } = setup()
    stash.handle({ op: 'set', key: KEY })
    clock.set(50_000)
    stash.handle({ op: 'get' })
    clock.set(60_001)
    expect(stash.handle({ op: 'get' })).toEqual({ key: null })
  })

  it('extends the window on touch', () => {
    const { stash, clock } = setup()
    stash.handle({ op: 'set', key: KEY })
    clock.set(50_000)
    expect(stash.handle({ op: 'touch' })).toEqual({ key: null })
    clock.set(110_000)
    expect(stash.handle({ op: 'get' })).toEqual({ key: KEY })
    clock.set(110_001)
    expect(stash.handle({ op: 'get' })).toEqual({ key: null })
  })

  it('does not revive an expired key on touch', () => {
    const { stash, clock } = setup()
    stash.handle({ op: 'set', key: KEY })
    clock.set(60_001)
    stash.handle({ op: 'touch' })
    expect(stash.handle({ op: 'get' })).toEqual({ key: null })
  })

  it('does nothing on touch without a key', () => {
    const { stash, clock } = setup()
    stash.handle({ op: 'touch' })
    clock.set(1)
    expect(stash.handle({ op: 'get' })).toEqual({ key: null })
  })

  it('empties the stash on clear', () => {
    const { stash } = setup()
    stash.handle({ op: 'set', key: KEY })
    expect(stash.handle({ op: 'clear' })).toEqual({ key: null })
    expect(stash.handle({ op: 'get' })).toEqual({ key: null })
  })

  it('sweeps an expired key', () => {
    const { stash, clock } = setup()
    stash.handle({ op: 'set', key: KEY })
    clock.set(60_000)
    stash.sweep()
    expect(stash.handle({ op: 'get' })).toEqual({ key: KEY })
    clock.set(60_001)
    stash.sweep()
    clock.set(0)
    expect(stash.handle({ op: 'get' })).toEqual({ key: null })
  })

  it('does not hand out its internal buffer', () => {
    const { stash } = setup()
    stash.handle({ op: 'set', key: KEY })
    const first = stash.handle({ op: 'get' }).key
    first?.fill(0)
    expect(stash.handle({ op: 'get' })).toEqual({ key: KEY })
  })

  it('treats a clock that moved backwards as expired', () => {
    const { stash, clock } = setup()
    clock.set(10_000)
    stash.handle({ op: 'set', key: KEY })
    clock.set(5_000)
    expect(stash.handle({ op: 'get' })).toEqual({ key: null })
  })

  it('honours a custom idle window', () => {
    let time = 0
    const stash = createSessionStash(() => time, 1_000)
    stash.handle({ op: 'set', key: KEY })
    time = 1_001
    expect(stash.handle({ op: 'get' })).toEqual({ key: null })
  })
})
