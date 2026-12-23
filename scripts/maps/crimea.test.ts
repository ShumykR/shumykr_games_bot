import { describe, expect, it } from 'vitest'
import type { MapConfig, SourceProperties } from './config.ts'
import { europe } from './europe.ts'
import { ukraine } from './ukraine.ts'
import { usa } from './usa.ts'
import { world } from './world.ts'

// Natural Earth admin-1 files Crimea and Sevastopol under Russia.
const crimea: [SourceProperties, [number, number]][] = [
  [{ adm0_a3: 'RUS', iso_3166_2: 'UA-43' }, [34.3, 45.3]],
  [{ adm0_a3: 'RUS', iso_3166_2: 'UA-40' }, [33.6, 44.6]],
]
const kherson: [SourceProperties, [number, number]] = [{ adm0_a3: 'UKR', iso_3166_2: 'UA-65' }, [33.4, 46.6]]

const territoryOf = (config: MapConfig, [properties, at]: [SourceProperties, [number, number]]) => {
  const key = config.key ? config.key(properties, at) : (properties[config.idProperty!] as string)
  return config.territories.find((t) => t.parts.includes(key))
}

describe.each([ukraine, europe, world])('Crimea on $id', (config) => {
  it('is in a territory that is Ukrainian', () => {
    for (const source of crimea) {
      const territory = territoryOf(config, source)
      expect(territory).toBeDefined()
      // Ukraine has Crimea as its own territory; the other maps merge it with Ukrainian land.
      const expected = config.id === 'ukraine' ? 'crimea' : territoryOf(config, kherson)!.id
      expect(territory!.id).toBe(expected)
      expect(territory!.parts.filter((part) => part.startsWith('RUS'))).toEqual([])
    }
  })
})

it('usa has no Crimea', () => {
  for (const source of crimea) expect(territoryOf(usa, source)).toBeUndefined()
})

it('europe has no part of Russia', () => {
  expect(europe.territories.flatMap((t) => t.parts).filter((part) => part.startsWith('RUS'))).toEqual([])
})
