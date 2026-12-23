import { describe, expect, it } from 'vitest'
import { parseRoute } from './router'

describe('parseRoute', () => {
  it('reads the screens from the address', () => {
    expect(parseRoute('/', '')).toEqual({ name: 'home' })
    expect(parseRoute('/r/abc234', '')).toEqual({ name: 'room', code: 'ABC234' })
    expect(parseRoute('/new', '?mode=quick')).toEqual({ name: 'new', mode: 'quick' })
    expect(parseRoute('/new', '?mode=zzz')).toEqual({ name: 'new', mode: 'friend' })
    expect(parseRoute('/queue', '?map=any')).toEqual({ name: 'queue', map: 'any' })
    expect(parseRoute('/queue', '?map=mars')).toEqual({ name: 'queue', map: 'any' })
    expect(parseRoute('/profile', '')).toEqual({ name: 'profile' })
    expect(parseRoute('/bot', '?seed=7&map=ukraine')).toEqual({ name: 'bot', map: 'ukraine', seed: 7 })
    expect(parseRoute('/bot', '')).toEqual({ name: 'bot', map: 'ukraine', seed: null })
    expect(parseRoute('/nothing/here', '')).toEqual({ name: 'home' })
  })
})
