import { testMap } from './testMap'
import type { Cell, GameState, PlayerId } from './types'

/**
 * Hand-built state for tests. Player 0 moves; the whole map is neutral with 1 unit
 * except the cells listed. Capitals: player 0 at r0c0, player 1 at r3c3.
 */
export function makeState(cells: Record<string, [PlayerId | null, number]> = {}, patch: Partial<GameState> = {}): GameState {
  const all: Record<string, Cell> = {}
  for (const t of testMap.territories) all[t.id] = { owner: null, units: 1 }
  const given: Record<string, [PlayerId | null, number]> = { r0c0: [0, 3], r3c3: [1, 3], ...cells }
  for (const [id, [owner, units]] of Object.entries(given)) all[id] = { owner, units }
  return {
    mapId: testMap.id,
    round: 1,
    first: 0,
    current: 0,
    phase: 'attack',
    attacksLeft: 3,
    cells: all,
    capitals: ['r0c0', 'r3c3'],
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
    ...patch,
  }
}
