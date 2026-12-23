import { describe, expect, it } from 'vitest'
import { seededRng } from '../engine/testRng'
import type { MapId } from '../engine'
import { QueueCore } from './QueueCore'

const MAPS: MapId[] = ['ukraine', 'europe', 'usa', 'world']
const queue = () => new QueueCore(MAPS)
const entry = (id: string, map: MapId | 'any', token = `token-${id}-xx`) => ({ id, token, map })

describe('queue', () => {
  const rng = seededRng(1)

  it('pairs two players on the same map and removes both', () => {
    const q = queue()
    expect(q.join(entry('a', 'usa'), rng)).toEqual({ match: null, replaced: null })
    expect(q.join(entry('b', 'usa'), rng).match).toEqual({ mapId: 'usa', ids: ['a', 'b'] })
    expect(q.join(entry('c', 'usa'), rng).match).toBeNull()
  })

  it('does not pair different maps', () => {
    const q = queue()
    q.join(entry('a', 'usa'), rng)
    expect(q.join(entry('b', 'europe'), rng).match).toBeNull()
    expect(q.join(entry('c', 'europe'), rng).match).toEqual({ mapId: 'europe', ids: ['b', 'c'] })
  })

  it('any matches a chosen map', () => {
    const q = queue()
    q.join(entry('a', 'any'), rng)
    expect(q.join(entry('b', 'world'), rng).match).toEqual({ mapId: 'world', ids: ['a', 'b'] })
    q.join(entry('c', 'europe'), rng)
    expect(q.join(entry('d', 'any'), rng).match).toEqual({ mapId: 'europe', ids: ['c', 'd'] })
  })

  it('both any get a random map', () => {
    const maps = new Set<MapId>()
    for (let i = 0; i < 100; i++) {
      const q = queue()
      q.join(entry('a', 'any'), rng)
      maps.add(q.join(entry('b', 'any'), rng).match!.mapId)
    }
    expect([...maps].sort()).toEqual([...MAPS].sort())
  })

  it('never pairs a token with itself; the newer socket replaces the older', () => {
    const q = queue()
    q.join(entry('a', 'usa', 'same-token'), rng)
    expect(q.join(entry('b', 'usa', 'same-token'), rng)).toEqual({ match: null, replaced: 'a' })
    expect(q.join(entry('c', 'usa'), rng).match).toEqual({ mapId: 'usa', ids: ['b', 'c'] })
  })
})
