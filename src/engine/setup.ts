import { CONFIG, sizeRules } from './config'
import { other, rings } from './rules'
import type { Cell, GameState, MapDef, PlayerId, Rng } from './types'

function shuffle<T>(list: T[], rng: Rng): T[] {
  const result = [...list]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

/**
 * All candidate capital pairs at the required distance. If the map has none, the distance
 * is relaxed to the largest available, so this always returns at least one pair.
 */
function capitalPairs(map: MapDef): [string, string][] {
  let candidates = map.territories.filter((t) => t.cap >= CONFIG.capitalMinCap)
  if (candidates.length < 2) candidates = [...map.territories].sort((a, b) => b.cap - a.cap).slice(0, 2)
  const pairs: { ids: [string, string]; distance: number }[] = []
  candidates.forEach((a, i) => {
    const byDistance = rings(map, a.id)
    for (const b of candidates.slice(i + 1)) {
      const distance = byDistance.findIndex((ring) => ring.includes(b.id))
      pairs.push({ ids: [a.id, b.id], distance })
    }
  })
  const required = Math.min(CONFIG.capitalMinDistance, Math.max(...pairs.map((p) => p.distance)))
  return pairs.filter((p) => p.distance >= required).map((p) => p.ids)
}

export function createGame(map: MapDef, rng: Rng, first?: PlayerId): GameState {
  const starter: PlayerId = first ?? (rng() < 0.5 ? 0 : 1)
  const rules = sizeRules(map.territories.length)
  const pairs = capitalPairs(map)
  const [a, b] = shuffle(pairs[Math.floor(rng() * pairs.length)], rng)
  const capitals: [string, string] = [a, b]

  const cells: Record<string, Cell> = {}
  const neutralSpread = CONFIG.neutralUnitsMax - CONFIG.neutralUnitsMin + 1
  for (const t of map.territories) {
    const units = CONFIG.neutralUnitsMin + Math.floor(rng() * neutralSpread)
    cells[t.id] = { owner: null, units: Math.min(units, t.cap) }
  }

  const rest = shuffle(
    map.territories.filter((t) => !capitals.includes(t.id)),
    rng,
  )
  for (const player of [starter, other(starter)]) {
    const total = player === starter ? rules.startTerritoriesFirst : rules.startTerritoriesSecond
    for (const t of rest.splice(0, total - 1)) cells[t.id] = { owner: player, units: Math.min(CONFIG.startUnits, t.cap) }
    cells[capitals[player]] = { owner: player, units: CONFIG.capitalUnits }
  }

  return {
    mapId: map.id,
    round: 1,
    first: starter,
    current: starter,
    phase: 'attack',
    attacksLeft: rules.firstTurnAttacks,
    cells,
    capitals,
    capitalClaimed: [false, false],
    hands: [[], []],
    drawChoice: null,
    captured: false,
    cardPlayed: false,
    assault: false,
    retreat: false,
    mobilize: false,
    fortified: [null, null],
    reinforcements: 0,
    winner: null,
    endReason: null,
  }
}
