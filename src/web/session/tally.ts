/** Attacks won and made by each player, counted from the events the client has seen. */
import type { GameEvent } from '../../engine/types'
import type { RoomSnapshot } from '../../shared/protocol'

export interface Tally {
  won: number
  total: number
}
export interface TallyState {
  version: number
  status: RoomSnapshot['status']
  tallies: [Tally, Tally]
  /** True if some moves of this match were never seen, for example while offline. */
  partial: boolean
}

export const emptyTallies = (): [Tally, Tally] => [
  { won: 0, total: 0 },
  { won: 0, total: 0 },
]

export function countAttacks(tallies: [Tally, Tally], events: GameEvent[]): [Tally, Tally] {
  const next: [Tally, Tally] = [{ ...tallies[0] }, { ...tallies[1] }]
  for (const e of events) {
    if (e.t !== 'attack') continue
    next[e.player].total++
    if (e.success) next[e.player].won++
  }
  return next
}

export function nextTally(before: TallyState | null, room: RoomSnapshot, events: GameEvent[]): TallyState {
  const { version, status } = room
  if (before && before.version === version) return { ...before, status }
  // The first version of a room is the deal, so anything later than that has been played without us.
  if (!before || before.status === 'waiting') {
    return { version, status, tallies: countAttacks(emptyTallies(), events), partial: status !== 'waiting' && version > 1 }
  }
  const gap = version !== before.version + 1
  if (before.status === 'over' && status === 'playing') return { version, status, tallies: countAttacks(emptyTallies(), events), partial: gap }
  return { version, status, tallies: countAttacks(before.tallies, events), partial: before.partial || gap }
}
