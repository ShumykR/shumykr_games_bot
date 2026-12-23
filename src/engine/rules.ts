import { CARD_TYPES, CONFIG, sizeRules } from './config'
import {
  GameError,
  type Action,
  type CardType,
  type GameErrorCode,
  type GameEvent,
  type GameState,
  type GameView,
  type MapDef,
  type PlayerId,
  type Rng,
  type TerritoryDef,
} from './types'

type Board = GameState | GameView
type Result = { state: GameState; events: GameEvent[] }

export const other = (p: PlayerId): PlayerId => (p === 0 ? 1 : 0)

function ensure(condition: unknown, code: GameErrorCode): asserts condition {
  if (!condition) throw new GameError(code)
}

function territory(map: MapDef, id: string): TerritoryDef {
  const found = map.territories.find((t) => t.id === id)
  ensure(found, 'bad_territory')
  return found
}

/** Ids by number of steps from the start: rings(map, id)[2] are those exactly two steps away. */
export function rings(map: MapDef, from: string): string[][] {
  const seen = new Set([from])
  const result: string[][] = []
  let ring = [from]
  while (ring.length) {
    result.push(ring)
    const next: string[] = []
    for (const id of ring) {
      for (const n of territory(map, id).neighbors) {
        if (!seen.has(n)) {
          seen.add(n)
          next.push(n)
        }
      }
    }
    ring = next
  }
  return result
}

const owned = (s: Board, player: PlayerId): string[] => Object.keys(s.cells).filter((id) => s.cells[id].owner === player)

/** Attacks a turn of this round starts with (the very first turn of the game has fewer). */
export const scheduledAttacks = (map: MapDef, round: number): number =>
  sizeRules(map.territories.length).attackSchedule.reduce<number>((allowed, row) => (round >= row.fromRound ? row.attacks : allowed), 0)

/** Extra reinforcements for a player with fewer territories than the opponent. */
export function catchUpIncome(mine: number, theirs: number, round: number): number {
  if (round > CONFIG.catchUpLastRound || mine >= theirs) return 0
  return Math.min(CONFIG.catchUpMax, Math.ceil((theirs - mine) / CONFIG.catchUpTerritories))
}

export interface IncomeParts {
  territories: number
  regions: number
  catchUp: number
  /** 0 or negative. */
  capitalLoss: number
}

export function incomeParts(map: MapDef, s: Board, player: PlayerId): IncomeParts {
  const mine = owned(s, player).length
  let regions = 0
  for (const region of map.regions) {
    const inRegion = map.territories.filter((t) => t.region === region.id)
    if (inRegion.length && inRegion.every((t) => s.cells[t.id].owner === player)) regions += region.bonus
  }
  return {
    territories: Math.ceil(mine / CONFIG.territoriesPerReinforcement),
    regions,
    catchUp: catchUpIncome(mine, owned(s, other(player)).length, s.round),
    capitalLoss: s.cells[s.capitals[player]].owner === player ? 0 : -CONFIG.capitalLossPenalty,
  }
}

export function incomeFor(map: MapDef, s: Board, player: PlayerId): number {
  const { territories, regions, catchUp, capitalLoss } = incomeParts(map, s, player)
  return Math.max(CONFIG.minIncome, territories + regions + catchUp + capitalLoss)
}

export function attackTargets(map: MapDef, s: Board, from: string, airborne = false): string[] {
  const cell = s.cells[from]
  if (!cell || cell.owner === null || cell.units < CONFIG.minAttackUnits) return []
  const reach = airborne ? (rings(map, from)[CONFIG.airborneDistance] ?? []) : territory(map, from).neighbors
  return reach.filter((id) => s.cells[id].owner !== cell.owner)
}

export function attackDice(s: Board, from: string): number {
  const cell = s.cells[from]
  return cell.units + (s.assault && cell.owner === s.current ? CONFIG.assaultBonus : 0)
}

export function defenseDice(s: Board, id: string): number {
  const { owner, units } = s.cells[id]
  if (owner === null) return units
  const capital = s.capitals[owner] === id ? CONFIG.capitalDefenseBonus : 0
  const fortify = s.fortified[owner] === id ? CONFIG.fortifyBonus : 0
  return units + capital + fortify
}

/** Spreads the available reinforcements one by one: front first, weakest first, capital on equal units. */
export function autoPlacements(map: MapDef, s: Board, player: PlayerId): Record<string, number> {
  const placements: Record<string, number> = {}
  if (s.phase !== 'reinforce' || s.current !== player) return placements
  const mine = map.territories
    .filter((t) => s.cells[t.id].owner === player)
    .map((t) => ({
      id: t.id,
      cap: t.cap,
      units: s.cells[t.id].units,
      rear: t.neighbors.every((n) => s.cells[n].owner === player) ? 1 : 0,
      plain: s.capitals[player] === t.id ? 0 : 1,
    }))
  for (let left = s.reinforcements; left > 0; left--) {
    const [best] = mine.filter((t) => t.units < t.cap).sort((a, b) => a.rear - b.rear || a.units - b.units || a.plain - b.plain)
    if (!best) break
    best.units++
    placements[best.id] = (placements[best.id] ?? 0) + 1
  }
  return placements
}

// --- applying actions. Everything below mutates a private copy of the state. ---

interface Turn {
  map: MapDef
  s: GameState
  rng: Rng
  events: GameEvent[]
}

const randomCard = (rng: Rng, from: readonly CardType[] = CARD_TYPES): CardType => from[Math.floor(rng() * from.length)]

const roll = (rng: Rng, dice: number): number[] => Array.from({ length: dice }, () => 1 + Math.floor(rng() * CONFIG.dieSides))

const sum = (values: number[]): number => values.reduce((a, b) => a + b, 0)

function giveCard({ s, events }: Turn, player: PlayerId, card: CardType) {
  s.hands[player].push(card)
  events.push({ t: 'draw', player, card })
}

function finish(s: GameState, winner: PlayerId | 'draw', reason: NonNullable<GameState['endReason']>) {
  s.phase = 'over'
  s.attacksLeft = 0
  s.winner = winner
  s.endReason = reason
  s.reinforcements = 0
  s.drawChoice = null
  s.assault = s.retreat = s.mobilize = false
}

function attack(turn: Turn, from: string, to: string, airborne: boolean) {
  const { map, s, rng, events } = turn
  const player = s.current
  ensure(Object.hasOwn(s.cells, from) && Object.hasOwn(s.cells, to), 'bad_territory')
  const source = s.cells[from]
  const target = s.cells[to]
  ensure(source.owner === player && target.owner !== player, 'bad_territory')
  ensure(source.units >= CONFIG.minAttackUnits, 'not_enough_units')
  const reach = airborne ? (rings(map, from)[CONFIG.airborneDistance] ?? []) : territory(map, from).neighbors
  ensure(reach.includes(to), 'not_adjacent')

  const attackRoll = roll(rng, attackDice(s, from))
  const defenseRoll = roll(rng, defenseDice(s, to))
  const success = sum(attackRoll) > sum(defenseRoll)
  const loser = target.owner
  const moved = success ? Math.min(source.units - 1, territory(map, to).cap) : 0

  if (success) {
    source.units -= moved
    s.cells[to] = { owner: player, units: moved }
    s.captured = true
    if (loser !== null && s.fortified[loser] === to) s.fortified[loser] = null
  } else {
    source.units = s.retreat ? Math.ceil(source.units / 2) : 1
  }
  s.assault = s.retreat = false
  s.attacksLeft--
  if (success && loser !== null && s.capitals[loser] === to) s.attacksLeft += CONFIG.capitalCaptureAttacks
  events.push({ t: 'attack', player, from, to, attack: attackRoll, defense: defenseRoll, success, moved, airborne })

  const enemy = other(player)
  if (success && to === s.capitals[enemy] && !s.capitalClaimed[enemy]) {
    s.capitalClaimed[enemy] = true
    if (s.hands[player].length < CONFIG.handLimit) giveCard(turn, player, randomCard(rng))
  }
  if (success && loser !== null && owned(s, loser).length === 0) {
    finish(s, player, 'elimination')
    events.push({ t: 'over', winner: player })
  } else if (s.attacksLeft === 0) {
    endAttackPhase(s)
  }
}

function endAttackPhase(s: GameState) {
  s.phase = 'maneuver'
  s.attacksLeft = 0
  s.assault = s.retreat = false
}

function playCard(turn: Turn, a: Extract<Action, { t: 'card' }>) {
  const { s, events } = turn
  const player = s.current
  const index = s.hands[player].indexOf(a.card)
  ensure(index >= 0, 'no_card')
  ensure(!s.cardPlayed, 'card_already_played')
  const inAttack = s.phase === 'attack'
  const beforeReinforce = inAttack || s.phase === 'maneuver'
  const beforeDraw = beforeReinforce || s.phase === 'reinforce'
  const target = a.target !== undefined && Object.hasOwn(s.cells, a.target) ? a.target : undefined

  s.hands[player].splice(index, 1)
  s.cardPlayed = true
  const announce = (id?: string) => events.push({ t: 'card', player, card: a.card, ...(id === undefined ? {} : { target: id }) })

  switch (a.card) {
    case 'assault':
    case 'retreat':
      ensure(inAttack, 'wrong_phase')
      s[a.card] = true
      announce()
      break
    case 'airborne':
      ensure(inAttack, 'wrong_phase')
      ensure(a.from !== undefined && target !== undefined, 'bad_territory')
      announce(target)
      attack(turn, a.from, target, true)
      break
    case 'fortify':
      ensure(beforeDraw, 'wrong_phase')
      ensure(target !== undefined && s.cells[target].owner === player, 'bad_territory')
      s.fortified[player] = target
      announce(target)
      break
    case 'sabotage': {
      ensure(beforeReinforce, 'wrong_phase')
      ensure(target !== undefined && s.cells[target].owner === other(player), 'bad_territory')
      const cell = s.cells[target]
      ensure(cell.units > 1, 'not_enough_units')
      cell.units = Math.max(1, cell.units - CONFIG.sabotageDamage)
      announce(target)
      break
    }
    case 'mobilize':
      ensure(beforeDraw, 'wrong_phase')
      s.mobilize = true
      if (s.phase === 'reinforce') s.reinforcements += CONFIG.mobilizeBonus
      announce()
      break
  }
}

function enterReinforce({ map, s }: Turn) {
  s.phase = 'reinforce'
  s.reinforcements = incomeFor(map, s, s.current) + (s.mobilize ? CONFIG.mobilizeBonus : 0)
}

function maneuver(turn: Turn, from: string, to: string, count: number) {
  const { map, s, events } = turn
  const player = s.current
  ensure(Object.hasOwn(s.cells, from) && Object.hasOwn(s.cells, to), 'bad_territory')
  const source = s.cells[from]
  const target = s.cells[to]
  ensure(source.owner === player && target.owner === player, 'bad_territory')
  ensure(territory(map, from).neighbors.includes(to), 'not_adjacent')
  ensure(Number.isInteger(count) && count >= 1, 'bad_count')
  ensure(count < source.units, 'not_enough_units')
  ensure(target.units + count <= territory(map, to).cap, 'over_cap')
  source.units -= count
  target.units += count
  events.push({ t: 'maneuver', player, from, to, count })
  enterReinforce(turn)
}

function reinforce(turn: Turn, placements: Record<string, number>) {
  const { map, s, events } = turn
  const player = s.current
  ensure(placements && typeof placements === 'object', 'bad_action')
  const placed: Record<string, number> = {}
  let total = 0
  for (const [id, count] of Object.entries(placements)) {
    ensure(Object.hasOwn(s.cells, id) && s.cells[id].owner === player, 'bad_territory')
    ensure(Number.isInteger(count) && count >= 0, 'bad_count')
    if (count === 0) continue
    ensure(s.cells[id].units + count <= territory(map, id).cap, 'over_cap')
    s.cells[id].units += count
    placed[id] = count
    total += count
  }
  ensure(total <= s.reinforcements, 'bad_count')
  s.reinforcements = 0
  events.push({ t: 'reinforce', player, placements: placed })

  if (!s.captured || s.hands[player].length >= CONFIG.handLimit) return endTurn(turn)
  if (owned(s, player).length >= owned(s, other(player)).length) {
    giveCard(turn, player, randomCard(turn.rng))
    return endTurn(turn)
  }
  // Behind on territories: offer distinct cards to choose from.
  const pool = [...CARD_TYPES]
  s.drawChoice = Array.from({ length: CONFIG.drawChoiceSize }, () => pool.splice(pool.indexOf(randomCard(turn.rng, pool)), 1)[0])
  s.phase = 'draw'
}

function winnerOnPoints(s: GameState): PlayerId | 'draw' {
  const units = (p: PlayerId) => sum(owned(s, p).map((id) => s.cells[id].units))
  const lead = owned(s, 0).length - owned(s, 1).length || units(0) - units(1)
  return lead > 0 ? 0 : lead < 0 ? 1 : 'draw'
}

function endTurn({ map, s, events }: Turn) {
  if (s.current !== s.first) {
    if (s.round >= CONFIG.maxRounds) {
      const winner = winnerOnPoints(s)
      finish(s, winner, 'rounds')
      events.push({ t: 'over', winner })
      return
    }
    s.round++
  }
  s.current = other(s.current)
  s.phase = 'attack'
  s.captured = s.cardPlayed = s.assault = s.retreat = s.mobilize = false
  s.reinforcements = 0
  s.fortified[s.current] = null
  s.attacksLeft = scheduledAttacks(map, s.round)
  events.push({ t: 'turn', player: s.current, round: s.round })
}

export function forfeit(s: GameState, loser: PlayerId, reason: 'resign' | 'timeout'): GameState {
  if (s.phase === 'over') return s
  const state = structuredClone(s)
  finish(state, other(loser), reason)
  return state
}

export function applyAction(map: MapDef, state: GameState, player: PlayerId, a: Action, rng: Rng): Result {
  ensure(state.phase !== 'over', 'game_over')
  if (a.t === 'resign') {
    return { state: forfeit(state, player, 'resign'), events: [{ t: 'over', winner: other(player) }] }
  }
  ensure(player === state.current, 'not_your_turn')

  const turn: Turn = { map, s: structuredClone(state), rng, events: [] }
  const { s } = turn
  const inPhase = (phase: GameState['phase']) => ensure(s.phase === phase, 'wrong_phase')

  switch (a.t) {
    case 'attack':
      inPhase('attack')
      attack(turn, a.from, a.to, false)
      break
    case 'card':
      playCard(turn, a)
      break
    case 'endAttack':
      inPhase('attack')
      endAttackPhase(s)
      break
    case 'maneuver':
      inPhase('maneuver')
      maneuver(turn, a.from, a.to, a.count)
      break
    case 'skipManeuver':
      inPhase('maneuver')
      enterReinforce(turn)
      break
    case 'reinforce':
      inPhase('reinforce')
      reinforce(turn, a.placements)
      break
    case 'pickCard': {
      inPhase('draw')
      const card = Number.isInteger(a.index) ? s.drawChoice?.[a.index] : undefined
      ensure(card, 'bad_action')
      s.drawChoice = null
      giveCard(turn, player, card)
      endTurn(turn)
      break
    }
    default:
      throw new GameError('bad_action')
  }
  return { state: turn.s, events: turn.events }
}

/** Ends the current turn on timeout: skips the rest, auto-reinforces and picks a random card. */
export function finishTurn(map: MapDef, state: GameState, rng: Rng): Result {
  const player = state.current
  const events: GameEvent[] = []
  let s = state
  while (s.phase !== 'over' && s.current === player) {
    const action: Action =
      s.phase === 'attack'
        ? { t: 'endAttack' }
        : s.phase === 'maneuver'
          ? { t: 'skipManeuver' }
          : s.phase === 'reinforce'
            ? { t: 'reinforce', placements: autoPlacements(map, s, player) }
            : { t: 'pickCard', index: Math.floor(rng() * s.drawChoice!.length) }
    const step = applyAction(map, s, player, action, rng)
    s = step.state
    events.push(...step.events)
  }
  return { state: s, events }
}
