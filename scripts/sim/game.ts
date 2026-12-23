import { chooseAction } from '../../src/bot'
import { applyAction, createGame, viewFor, type GameState, type MapDef, type PlayerId } from '../../src/engine'
import { seededRng } from '../../src/engine/testRng'

/** Position at the end of this round is what "after round 5" refers to. */
export const MID_ROUND = 5

export interface GameRecord {
  first: PlayerId
  winner: PlayerId | 'draw'
  reason: NonNullable<GameState['endReason']>
  /** Player turns, both players together. */
  turns: number
  /** Difference in territories at the end. */
  gap: number
  /** Starting capitals of the first and of the second player. */
  capitals: [string, string]
  /** null when the game ended before the end of round 5. */
  mid: {
    /** More territories, then more units; null when level on both. */
    leader: PlayerId | null
    /** Holder of each region whose bonus someone has. */
    regions: Record<string, PlayerId>
  } | null
}

function standing(s: GameState) {
  const territories = [0, 0]
  const units = [0, 0]
  for (const cell of Object.values(s.cells)) {
    if (cell.owner === null) continue
    territories[cell.owner]++
    units[cell.owner] += cell.units
  }
  return { territories: territories[0] - territories[1], units: units[0] - units[1] }
}

function midGame(map: MapDef, s: GameState): NonNullable<GameRecord['mid']> {
  const { territories, units } = standing(s)
  const lead = territories || units
  const regions: Record<string, PlayerId> = {}
  for (const region of map.regions) {
    const [head, ...rest] = map.territories.filter((t) => t.region === region.id).map((t) => s.cells[t.id].owner)
    if (head !== null && head !== undefined && rest.every((owner) => owner === head)) regions[region.id] = head
  }
  return { leader: lead > 0 ? 0 : lead < 0 ? 1 : null, regions }
}

/** One bot against bot game, fully determined by the seed. */
export function playGame(map: MapDef, seed: number): GameRecord {
  const rng = seededRng(seed)
  let s = createGame(map, rng)
  const first = s.first
  const second: PlayerId = first === 0 ? 1 : 0
  let turns = 1
  let mid: GameRecord['mid'] = null
  while (s.phase !== 'over') {
    const { state, events } = applyAction(map, s, s.current, chooseAction(map, viewFor(s, s.current), rng), rng)
    s = state
    for (const e of events) {
      if (e.t !== 'turn') continue
      turns++
      if (e.round === MID_ROUND + 1 && e.player === first) mid = midGame(map, s)
    }
  }
  return {
    first,
    winner: s.winner!,
    reason: s.endReason!,
    turns,
    gap: Math.abs(standing(s).territories),
    capitals: [s.capitals[first], s.capitals[second]],
    mid,
  }
}
