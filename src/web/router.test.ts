import { describe, expect, it } from 'vitest'
import { parseRoute } from './router'

describe('parseRoute', () => {
  it('reads the screens from the address', () => {
    expect(parseRoute('/', '')).toEqual({ name: 'home' })
    expect(parseRoute('/conquest', '')).toEqual({ name: 'home' })
    expect(parseRoute('/games', '')).toEqual({ name: 'games' })
    expect(parseRoute('/r/abc234', '')).toEqual({ name: 'room', code: 'ABC234' })
    expect(parseRoute('/play/abc2', '')).toEqual({ name: 'play', friend: 'abc2' })
    expect(parseRoute('/play/../x', '')).toEqual({ name: 'home' })
    expect(parseRoute('/new', '?mode=quick')).toEqual({ name: 'new', mode: 'quick' })
    expect(parseRoute('/new', '?mode=zzz')).toEqual({ name: 'new', mode: 'friend' })
    expect(parseRoute('/queue', '?map=any')).toEqual({ name: 'queue', map: 'any' })
    expect(parseRoute('/queue', '?map=mars')).toEqual({ name: 'queue', map: 'any' })
    expect(parseRoute('/profile', ''), 'a link of older versions').toEqual({ name: 'home' })
    expect(parseRoute('/bot', '?seed=7&map=ukraine')).toEqual({ name: 'bot', map: 'ukraine', seed: 7 })
    expect(parseRoute('/bot', '')).toEqual({ name: 'bot', map: 'ukraine', seed: null })
    expect(parseRoute('/nothing/here', '')).toEqual({ name: 'home' })
  })

  it('leads links to a replaced map to the new one', () => {
    expect(parseRoute('/bot', '?map=world')).toMatchObject({ map: 'world2' })
    expect(parseRoute('/queue', '?map=europe')).toEqual({ name: 'queue', map: 'europe2' })
  })

  it('stages a seeded bot match, and only a seeded one', () => {
    expect(parseRoute('/bot', '?seed=5&first=1&hand=fortify,nonsense,assault,retreat,mobilize')).toMatchObject({
      name: 'bot',
      seed: 5,
      first: 1,
      hand: ['fortify', 'assault', 'retreat'],
    })
    const unseeded = parseRoute('/bot', '?first=1&hand=fortify')
    expect(unseeded).not.toHaveProperty('hand')
    expect(unseeded).not.toHaveProperty('first')
  })

  it('has a rules page', () => {
    expect(parseRoute('/rules', '')).toEqual({ name: 'rules' })
  })
})

describe('the broken phone', () => {
  it('has addresses of its own', () => {
    expect(parseRoute('/phone', '')).toEqual({ name: 'phone' })
    expect(parseRoute('/phone/r/ab12cd', '')).toEqual({ name: 'phone', code: 'AB12CD' })
    expect(parseRoute('/phone/play/abcd2345', '')).toEqual({ name: 'phone', friend: 'abcd2345' })
  })
})

it('submarines have an address of their own', () => {
  expect(parseRoute('/sub', '')).toEqual({ name: 'sub' })
  expect(parseRoute('/sub/r/abc234', '')).toEqual({ name: 'sub', code: 'ABC234' })
  expect(parseRoute('/sub/play/ref7', '')).toEqual({ name: 'sub', friend: 'ref7' })
})

it('the bear has an address of its own', () => {
  expect(parseRoute('/crowd', '')).toEqual({ name: 'crowd' })
  expect(parseRoute('/crowd/r/ab12cd', '')).toEqual({ name: 'crowd', code: 'AB12CD' })
  expect(parseRoute('/crowd/play/ref7', '')).toEqual({ name: 'crowd', friend: 'ref7' })
  expect(parseRoute('/crowd', '?seed=5&seconds=30')).toEqual({ name: 'crowd', seed: 5, seconds: 30 })
  expect(parseRoute('/crowd', '?seed=x')).toEqual({ name: 'crowd' })
  expect(parseRoute('/rail/r/ab12cd', '')).toEqual({ name: 'rail', code: 'AB12CD' })
  expect(parseRoute('/rail/play/ref7', '')).toEqual({ name: 'rail', friend: 'ref7' })
  expect(parseRoute('/rail', '?seed=5')).toEqual({ name: 'rail', seed: 5 })
  expect(parseRoute('/kitchen', '')).toEqual({ name: 'kitchen' })
  expect(parseRoute('/kitchen/r/ab12cd', '')).toEqual({ name: 'kitchen', code: 'AB12CD' })
  expect(parseRoute('/kitchen/play/ref7', '')).toEqual({ name: 'kitchen', friend: 'ref7' })
  expect(parseRoute('/kitchen', '?seed=5')).toEqual({ name: 'kitchen', seed: 5 })
  expect(parseRoute('/bear', '')).toEqual({ name: 'bear' })
  expect(parseRoute('/bear/r/ab12cd', '')).toEqual({ name: 'bear', code: 'AB12CD' })
  expect(parseRoute('/bear/play/ref7', '')).toEqual({ name: 'bear', friend: 'ref7' })
})
