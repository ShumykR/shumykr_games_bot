/** The rules of a turn. Pure: both orders come together, and a new state comes back with what happened. */
import { col, district, isSea, row, spread, step, steps } from './sea'
import { HEADINGS, SYSTEMS, type Act, type Boat, type Cell, type Heading, type Heard, type Move, type Order, type Side, type SubEvent, type SubState, type SubView, type System } from './types'

export const HULL = 4
export const COST: Record<System, number> = { torpedo: 3, sonar: 2, silent: 3 }
export const RANGE = 4
export const SILENT_STEPS = 2
export const TURN_MS = 25 * 1000
/** The turn is shown for a moment before the clock of the next one starts. */
export const SHOW_MS = 2500
/** From this turn on, and every few turns after it, both districts are announced. */
const DISTRICTS_FROM = 30
const DISTRICTS_EVERY = 5

/** The four pipes: on which heading each system has its valve there. A pipe broken whole is mended whole. */
export const PIPES: Record<System, Heading>[] = [
  { torpedo: 0, sonar: 1, silent: 2 },
  { torpedo: 1, sonar: 2, silent: 3 },
  { torpedo: 2, sonar: 3, silent: 0 },
  { torpedo: 3, sonar: 0, silent: 1 },
]
export const pipeOf = (system: System, heading: Heading) => PIPES.findIndex((p) => p[system] === heading)

export const NO_ORDER: Order = { move: null, act: null, charge: null, valve: null }

const intact = (): Boat['broken'] => ({ torpedo: [false, false, false, false], sonar: [false, false, false, false], silent: [false, false, false, false] })

function launch(cell: Cell): Boat {
  if (!isSea(col(cell), row(cell))) throw new Error(`not at sea: ${cell}`)
  return { cell, hull: HULL, trail: [cell], charge: { torpedo: 0, sonar: 0, silent: 0 }, charging: 'torpedo', broken: intact(), owed: null, heading: null, heard: [], log: [{ turn: 0, cell }] }
}

export const createGame = (cells: [Cell, Cell]): SubState => ({ turn: 1, boats: [launch(cells[0]), launch(cells[1])], shots: [], over: null })

/** All three valves of a heading are broken: the boat cannot go there. */
export const jammed = (boat: Boat, heading: Heading) => SYSTEMS.every((s) => boat.broken[s][heading])

/** The cells passed, or null if something is in the way. */
export function way(boat: Pick<Boat, 'cell' | 'trail' | 'broken'>, heading: Heading, count = 1): Cell[] | null {
  if (SYSTEMS.every((s) => boat.broken[s][heading])) return null
  const cells: Cell[] = []
  let at = boat.cell
  for (let i = 0; i < count; i++) {
    const next = step(at, heading)
    if (next === null || boat.trail.includes(next)) return null
    cells.push((at = next))
  }
  return cells
}

export const works = (boat: Boat, system: System) => !boat.broken[system].some(Boolean)
export const usable = (boat: Boat, system: System) => boat.charge[system] >= COST[system] && works(boat, system)
export const inRange = (from: Cell, target: Cell) => target !== from && steps(from, target) <= RANGE && isSea(col(target), row(target))
export const damageAt = (cell: Cell, blast: Cell) => Math.max(0, 2 - spread(cell, blast))

export const mayMove = (boat: Boat, move: Move) =>
  move.t === 'surface' || (move.t === 'course' ? way(boat, move.heading) !== null : usable(boat, 'silent') && way(boat, move.heading, SILENT_STEPS) !== null)
export const mayAct = (boat: Boat, act: Act) => usable(boat, act.t) && (act.t === 'sonar' || inRange(boat.cell, act.cell))

/** For a crew that has not chosen: on as before if possible, else anywhere, else up. */
export function autopilot(boat: Boat): Move {
  const heading = [...(boat.heading === null ? [] : [boat.heading]), ...HEADINGS].find((h) => way(boat, h))
  return heading === undefined ? { t: 'surface' } : { t: 'course', heading }
}

/** The systems whose valve can still give way. */
export const valvesLeft = (boat: Boat): System[] => (boat.owed === null ? [] : SYSTEMS.filter((s) => !boat.broken[s][boat.owed!]))

/** How dear a working system is: without torpedoes nobody wins. */
const KEEP: Record<System, number> = { torpedo: 3, sonar: 0.5, silent: 0 }

/** Whether this valve is the last whole one on its pipe, so that breaking it mends the pipe. */
export function mends(boat: Boat, system: System, heading: Heading): boolean {
  const pipe = PIPES[pipeOf(system, heading)]
  return !boat.broken[system][heading] && SYSTEMS.every((s) => s === system || boat.broken[s][pipe[s]])
}

/** The valve that costs the least: mends a pipe, or spoils what is spoilt already or far from charged. */
export function chooseValve(boat: Boat): System | null {
  const heading = boat.owed
  const left = valvesLeft(boat)
  if (heading === null || !left.length) return null
  const worth = (system: System) => {
    if (mends(boat, system, heading)) return 10
    return (works(boat, system) ? -KEEP[system] : 3) - boat.charge[system] / COST[system]
  }
  return left.reduce((best, s) => (worth(s) > worth(best) ? s : best))
}

/** Where the charge of a course goes, given what the crew wishes. */
export function chargeTo(boat: Boat, wish: System | null): System | null {
  const full = (s: System) => boat.charge[s] >= COST[s]
  for (const s of [wish, boat.charging]) if (s && !full(s)) return s
  const rest = SYSTEMS.filter((s) => !full(s))
  return rest.length ? rest.reduce((a, b) => (boat.charge[b] / COST[b] < boat.charge[a] / COST[a] ? b : a)) : null
}

function breakValve(boat: Boat, wish: System | null): { system: System; heading: Heading; mended: boolean } | null {
  const heading = boat.owed
  const system = wish && valvesLeft(boat).includes(wish) ? wish : chooseValve(boat)
  boat.owed = null
  if (heading === null || system === null) return null
  boat.broken[system][heading] = true
  const pipe = PIPES[pipeOf(system, heading)]
  const mended = SYSTEMS.every((s) => boat.broken[s][pipe[s]])
  if (mended) for (const s of SYSTEMS) boat.broken[s][pipe[s]] = false
  return { system, heading, mended }
}

function sail(boat: Boat, move: Move, turn: number): Heard {
  if (move.t === 'surface') {
    boat.trail = [boat.cell]
    boat.broken = intact()
    boat.owed = null
    return { t: 'surface', district: district(boat.cell) }
  }
  const cells = way(boat, move.heading, move.t === 'silent' ? SILENT_STEPS : 1)!
  boat.trail.push(...cells)
  boat.log.push(...cells.map((cell) => ({ turn, cell })))
  boat.cell = cells[cells.length - 1]
  boat.heading = move.heading
  return move.t === 'silent' ? { t: 'silent' } : { t: 'course', heading: move.heading }
}

/** Plays one turn. A part of an order that is not allowed counts as not given. */
export function resolveTurn(before: SubState, orders: [Order, Order]): { state: SubState; events: SubEvent[] } {
  if (before.over) return { state: before, events: [] }
  const state = structuredClone(before)
  const { boats, turn } = state
  const events: SubEvent[] = []
  const sides: Side[] = [0, 1]
  const other = (side: Side) => (1 - side) as Side
  const acts = sides.map((side) => (orders[side].act && mayAct(boats[side], orders[side].act!) ? orders[side].act : null))
  const moves = sides.map((side) => (orders[side].move && mayMove(boats[side], orders[side].move!) ? orders[side].move! : autopilot(boats[side])))

  // 1. Torpedoes, both at once: a boat that sinks has still fired.
  for (const side of sides) {
    const act = acts[side]
    if (act?.t !== 'torpedo') continue
    const damage = boats.map((b) => damageAt(b.cell, act.cell)) as [number, number]
    boats[side].charge.torpedo = 0
    for (const s of sides) {
      boats[s].hull = Math.max(0, boats[s].hull - damage[s])
      boats[s].heard.push({ t: 'blast', cell: act.cell, damage: damage[s], fired: s === side })
    }
    state.shots.push({ turn, by: side, cell: act.cell, damage, miss: spread(boats[other(side)].cell, act.cell) })
    events.push({ t: 'torpedo', by: side, cell: act.cell, damage })
  }
  // 2. The end.
  if (boats.some((b) => b.hull === 0)) {
    const winner = sides.find((s) => boats[s].hull > 0) ?? null
    state.over = { winner }
    events.push({ t: 'over', winner })
    return { state, events }
  }
  // 3. Moves, the charge, and the valve of the course before.
  for (const side of sides) {
    const boat = boats[side]
    const move = moves[side]
    const heard = sail(boat, move, turn)
    boat.heard.push(heard)
    events.push({ t: 'moved', by: side, heard })
    if (move.t === 'surface') continue
    if (move.t === 'silent') boat.charge.silent = 0
    else {
      const to = chargeTo(boat, orders[side].charge)
      if (to) {
        boat.charge[to]++
        boat.charging = to
      }
    }
    const broke = breakValve(boat, orders[side].valve)
    if (broke) events.push({ t: 'broke', by: side, ...broke })
    boat.owed = move.heading
  }
  // 4. Sonars see the new places.
  for (const side of sides) {
    const act = acts[side]
    if (act?.t !== 'sonar') continue
    const foe = boats[other(side)]
    const at = act.axis === 'row' ? row(foe.cell) : col(foe.cell)
    boats[side].charge.sonar = 0
    foe.heard.push({ t: 'sonar', axis: act.axis, at })
    events.push({ t: 'sonar', by: side, axis: act.axis, at })
  }
  if (turn >= DISTRICTS_FROM && (turn - DISTRICTS_FROM) % DISTRICTS_EVERY === 0) {
    for (const side of sides) {
      boats[side].heard.push({ t: 'district', district: district(boats[side].cell) })
      events.push({ t: 'district', of: side, district: district(boats[side].cell) })
    }
  }
  state.turn++
  return { state, events }
}

/** Nobody is left in these boats. */
export const abandon = (state: SubState, sides: Side[]): SubState => ({ ...state, over: { winner: sides.length === 1 ? ((1 - sides[0]) as Side) : null, abandoned: true } })

/** What a crew may see: its own boat whole, and of the other only what it has heard. */
export function viewFor(state: SubState, side: Side): SubView {
  const foe = state.boats[1 - side]
  const me = structuredClone(state.boats[side])
  return {
    turn: state.turn,
    side,
    // That a sonar touched the boat is known, but not what it showed.
    me: { ...me, heard: state.over ? me.heard : me.heard.filter((h) => h.t !== 'sonar') },
    foe: { hull: foe.hull, heard: structuredClone(foe.heard) },
    shots: state.shots.map(({ miss: _, ...shot }) => shot),
    over: state.over,
    reveal: state.over && { logs: [state.boats[0].log, state.boats[1].log], shots: state.shots },
  }
}

export const eventsFor = (events: SubEvent[], side: Side): SubEvent[] =>
  events.flatMap((e): SubEvent[] => {
    if (e.t === 'broke') return e.by === side ? [e] : []
    if (e.t === 'sonar') return [e.by === side ? e : { t: 'sonar', by: e.by }]
    return [e]
  })
