import { expect, it } from 'vitest'
import { seededRng } from '../engine/testRng'
import { forgetOnce } from './forget'
import { NAMELESS, People } from './People'
import { memory } from './testStore'

it('forgets friends and rooms once, but not blocks and permissions', () => {
  const store = memory()
  const people = new People(store, seededRng(1))
  people.seen(1, true)
  people.rename(1, { nick: 'Лисиця', avatar: 3 })
  people.befriend(1, 2, 5)
  people.save(1, { ...people.player(1), blocked: [2] })
  const { ref } = people.player(1)
  const rooms = ['invite:A', 'pair:1:2', 'room:A', 'pinv:A:2', 'ppair:1:2', 'proom:A', 'sinv:A:2', 'spair:1:2', 'sroom:A', 'binv:A:2', 'bpair:1:2', 'broom:A']
  for (const key of [...rooms, 'arena:cursor', 'arena:lobby:A', 'origin']) store.put(key, 'x')

  forgetOnce(store)
  expect(people.friends(1)).toEqual([])
  expect(people.friends(2)).toEqual([])
  expect(people.player(1)).toEqual({ ref, nick: NAMELESS, avatar: 0, canWrite: true, friends: [], blocked: [2] })
  for (const key of rooms) expect(store.get(key), key).toBeUndefined()
  for (const key of ['arena:cursor', 'arena:lobby:A', 'origin']) expect(store.get(key), key).toBe('x')

  people.befriend(1, 2, 9)
  forgetOnce(store)
  expect(people.friends(1)).toHaveLength(1)
})
