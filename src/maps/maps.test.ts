import { describe, expect, it } from 'vitest'
import { applyAction, createGame, finishTurn } from '../engine'
import { randomAction } from '../engine/testPlay'
import { seededRng } from '../engine/testRng'
import type { MapDef, MapId } from '../engine/types'
import { rings } from '../engine/rules'
import { ALL_MAP_IDS, currentMapId, getMap, MAP_IDS } from '.'

/** Rings of an "M x y L x y ... Z" path. */
const ringsOf = (path: string): [number, number][][] =>
  path
    .split('Z')
    .filter(Boolean)
    .map((ring) => {
      const n = ring.match(/-?[\d.]+/g)!.map(Number)
      return Array.from({ length: n.length / 2 }, (_, i) => [n[2 * i], n[2 * i + 1]] as [number, number])
    })

/** Even-odd point in path. */
function inside(path: string, [x, y]: [number, number]): boolean {
  let result = false
  for (const ring of ringsOf(path)) {
    ring.forEach(([ax, ay], i) => {
      const [bx, by] = ring[(i + 1) % ring.length]
      if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) result = !result
    })
  }
  return result
}

function reachable(map: MapDef): number {
  const seen = new Set([map.territories[0].id])
  for (const id of seen) {
    for (const n of map.territories.find((t) => t.id === id)!.neighbors) seen.add(n)
  }
  return seen.size
}

it('offers four maps, and keeps the replaced ones for matches already begun', () => {
  expect([...MAP_IDS].sort()).toEqual(['europe2', 'ukraine', 'usa', 'world2'])
  expect([...ALL_MAP_IDS].sort()).toEqual(['europe', 'europe2', 'ukraine', 'usa', 'world', 'world2'])
  // The territories of these are in stored rooms.
  expect(getMap('europe').territories).toHaveLength(37)
  expect(getMap('world').territories).toHaveLength(45)
  expect(currentMapId('world')).toBe('world2')
  expect(currentMapId('usa')).toBe('usa')
  expect(currentMapId('mars')).toBeUndefined()
  expect(currentMapId(null)).toBeUndefined()
})

describe.each(MAP_IDS)('map %s', (id) => {
  const map = getMap(id)
  const ids = map.territories.map((t) => t.id)

  it('has its own id, unique territory ids and both names everywhere', () => {
    expect(map.id).toBe(id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const x of [map, ...map.territories, ...map.regions]) {
      expect(x.name.uk && x.name.en).toBeTruthy()
    }
  })

  it('is connected', () => {
    expect(reachable(map)).toBe(map.territories.length)
  })

  it('has symmetric neighbours without self or duplicates', () => {
    for (const t of map.territories) {
      expect(t.neighbors).not.toContain(t.id)
      expect(new Set(t.neighbors).size).toBe(t.neighbors.length)
      for (const n of t.neighbors) expect(map.territories.find((o) => o.id === n)?.neighbors).toContain(t.id)
    }
    for (const [a, b] of map.seaLinks) {
      expect(map.territories.find((t) => t.id === a)?.neighbors).toContain(b)
    }
  })

  it('puts each territory in exactly one existing region, with no empty region', () => {
    const regions = map.regions.map((r) => r.id)
    expect(new Set(regions).size).toBe(regions.length)
    for (const t of map.territories) expect(regions).toContain(t.region)
    for (const r of regions) expect(map.territories.some((t) => t.region === r)).toBe(true)
  })

  it('has caps 2-5 and region bonuses 1-3', () => {
    for (const t of map.territories) expect([2, 3, 4, 5]).toContain(t.cap)
    for (const r of map.regions) expect([1, 2, 3]).toContain(r.bonus)
  })

  it('has a frame with a longer side of 1000 (World: 3000) that holds all shapes', () => {
    expect(Math.max(map.width, map.height)).toBe(id === 'world2' ? 3000 : 1000)
    for (const t of map.territories) {
      expect(t.path.length).toBeGreaterThan(0)
      for (const [x, y] of ringsOf(t.path).flat()) {
        expect(x >= 0 && x <= map.width && y >= 0 && y <= map.height).toBe(true)
      }
    }
  })

  // Tiny countries sit closer: the camera comes near enough for them.
  const apart = { europe2: 24, world2: 32 }[id as string] ?? 44
  it(`has labels inside their own shape, at least ${apart} units apart`, () => {
    for (const t of map.territories) expect(inside(t.path, t.label), t.id).toBe(true)
    map.territories.forEach((a, i) => {
      for (const b of map.territories.slice(i + 1)) {
        const distance = Math.hypot(a.label[0] - b.label[0], a.label[1] - b.label[1])
        expect(distance, `${a.id} ${b.id}`).toBeGreaterThanOrEqual(apart)
      }
    })
  })

  it('has 3-10 territories in every region', () => {
    for (const r of map.regions) {
      const size = map.territories.filter((t) => t.region === r.id).length
      expect(size, r.id).toBeGreaterThanOrEqual(3)
      expect(size, r.id).toBeLessThanOrEqual(10)
    }
  })

  it('offers many capital pairs: cap 4 or more, at least 3 steps apart', () => {
    const candidates = map.territories.filter((t) => t.cap >= 4).map((t) => t.id)
    let pairs = 0
    candidates.forEach((a, i) => {
      const byDistance = rings(map, a)
      for (const b of candidates.slice(i + 1)) if (byDistance.findIndex((ring) => ring.includes(b)) >= 3) pairs++
    })
    // Ukraine has only 8 territories of cap 4 or more, Europe 10.
    expect(pairs).toBeGreaterThanOrEqual(id === 'ukraine' || id === 'europe2' ? 12 : 40)
  })

  it('is under 150 KB', () => {
    expect(new TextEncoder().encode(JSON.stringify(map)).length).toBeLessThan(150 * 1024)
  })

  it('completes 200 random games', () => {
    for (let game = 0; game < 200; game++) {
      const rng = seededRng(game + 1)
      let s = createGame(map, rng)
      for (let step = 0; s.phase !== 'over'; step++) {
        if (step >= 3000) throw new Error(`game ${game} does not end`)
        s = (rng() < 0.03 ? finishTurn(map, s, rng) : applyAction(map, s, s.current, randomAction(map, s, rng), rng)).state
      }
      expect(s.winner).not.toBeNull()
    }
  }, 60_000)
})

describe('ukraine', () => {
  const map = getMap('ukraine')
  const get = (id: string) => map.territories.find((t) => t.id === id)!

  it('has 25 territories including Crimea, linked to Kherson by land', () => {
    expect(map.territories.map((t) => t.id).sort()).toEqual(
      [
        'cherkasy', 'chernihiv', 'chernivtsi', 'crimea', 'dnipro', 'donetsk', 'ivano-frankivsk', 'kharkiv', 'kherson',
        'khmelnytskyi', 'kirovohrad', 'kyiv', 'luhansk', 'lviv', 'mykolaiv', 'odesa', 'poltava', 'rivne', 'sumy',
        'ternopil', 'vinnytsia', 'volyn', 'zakarpattia', 'zaporizhzhia', 'zhytomyr',
      ].sort(),
    )
    expect(get('crimea').neighbors).toContain('kherson')
  })

  it('links Odesa and Crimea by sea', () => {
    expect(map.seaLinks).toEqual([['odesa', 'crimea']])
    expect(get('crimea').neighbors).toEqual(['kherson', 'odesa'])
    expect(get('odesa').neighbors).toContain('crimea')
  })

  it('has caps by population, 5 only for Kyiv', () => {
    const byCap: Record<number, string[]> = {
      5: ['kyiv'],
      4: ['crimea', 'dnipro', 'donetsk', 'kharkiv', 'luhansk', 'lviv', 'odesa'],
      3: ['cherkasy', 'ivano-frankivsk', 'khmelnytskyi', 'poltava', 'rivne', 'vinnytsia', 'zakarpattia', 'zaporizhzhia', 'zhytomyr'],
      2: ['chernihiv', 'chernivtsi', 'kherson', 'kirovohrad', 'mykolaiv', 'sumy', 'ternopil', 'volyn'],
    }
    for (const [cap, ids] of Object.entries(byCap)) {
      expect(map.territories.filter((t) => t.cap === Number(cap)).map((t) => t.id).sort()).toEqual(ids)
    }
  })

  it('has the five regions of the spec', () => {
    expect(map.regions.map((r) => r.name.uk)).toEqual(['Захід', 'Північ', 'Центр', 'Південь', 'Схід'])
  })

  it('has no hole in Kyiv oblast and one piece of Crimea that includes Sevastopol', () => {
    expect(ringsOf(get('kyiv').path)).toHaveLength(1)
    expect(ringsOf(get('crimea').path)).toHaveLength(1)
  })

  it('matches real borders', () => {
    expect(get('lviv').neighbors.sort()).toEqual(['ivano-frankivsk', 'rivne', 'ternopil', 'volyn', 'zakarpattia'])
    expect(get('kyiv').neighbors.sort()).toEqual(['cherkasy', 'chernihiv', 'poltava', 'vinnytsia', 'zhytomyr'])
    expect(get('crimea').neighbors).toEqual(['kherson', 'odesa'])
  })
})

describe.each<[MapId, number, number]>([
  ['world2', 100, 130],
  ['europe2', 42, 42],
  ['usa', 33, 38],
])('%s size', (id, min, max) => {
  it(`has ${min}-${max} territories`, () => {
    expect(getMap(id).territories.length).toBeGreaterThanOrEqual(min)
    expect(getMap(id).territories.length).toBeLessThanOrEqual(max)
  })
})

describe('world', () => {
  it('links Alaska and the Far East across the edge of the map', () => {
    const map = getMap('world2')
    expect(map.seaLinks).toContainEqual(['alaska', 'far-east'])
    const [a, b] = ['alaska', 'far-east'].map((id) => map.territories.find((t) => t.id === id)!)
    expect(Math.abs(a.label[0] - b.label[0])).toBeGreaterThan(map.width / 2)
  })
})

describe('europe', () => {
  const map = getMap('europe2')
  const get = (id: string) => map.territories.find((t) => t.id === id)!

  it('has the regions of the spec', () => {
    expect(map.regions.map((r) => r.name.uk).sort()).toEqual(
      ['Північ', 'Захід', 'Південь', 'Центр', 'Балкани', 'Схід', 'Туреччина й Кавказ'].sort(),
    )
  })

  it('has no Russia', () => {
    expect(map.territories.filter((t) => /russia|kaliningrad|рос/i.test(t.id + t.name.uk))).toEqual([])
  })

  it('has whole countries with their real land borders', () => {
    expect(get('ukraine').neighbors).toEqual(['belarus', 'georgia', 'hungary', 'moldova', 'poland', 'romania', 'slovakia', 'turkey'])
    expect(get('germany').neighbors).toEqual(['austria', 'belgium', 'czechia', 'denmark', 'france', 'netherlands', 'poland', 'switzerland'])
    expect(get('kosovo').neighbors).toEqual(['albania', 'montenegro', 'north-macedonia', 'serbia'])
  })
})

describe('usa', () => {
  it('joins Alaska and Hawaii to the mainland by sea', () => {
    const linked = getMap('usa').seaLinks.flat()
    expect(linked).toContain('alaska')
    expect(linked).toContain('hawaii')
  })
})
