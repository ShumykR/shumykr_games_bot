import { describe, expect, it } from 'vitest'
import { autopilot, chooseValve, createGame, eventsFor, HULL, inRange, jammed, mayMove, mends, NO_ORDER, PIPES, resolveTurn, viewFor, way, works } from './rules'
import { cellAt, cellName, district, isSea, SEA } from './sea'
import type { Cell, Heading, Order, SubState } from './types'

const at = (name: string): Cell => {
  const found = SEA.find((c) => cellName(c) === name)
  if (found === undefined) throw new Error(name)
  return found
}
const go = (heading: Heading, rest: Partial<Order> = {}): Order => ({ ...NO_ORDER, move: { t: 'course', heading }, ...rest })
const up: Order = { ...NO_ORDER, move: { t: 'surface' } }
const [N, E, S, W] = [0, 1, 2, 3] as const
const game = (a = 'Е-8', b = 'Б-9') => createGame([at(a), at(b)])
const play = (state: SubState, ...turns: [Order, Order][]) => turns.reduce((s, orders) => resolveTurn(s, orders).state, state)
const armed = (state: SubState, ...sides: (0 | 1)[]) => {
  for (const s of sides) state.boats[s].charge = { torpedo: 3, sonar: 2, silent: 3 }
  return state
}

describe('the sea', () => {
  it('is twelve by ten, with 69 cells of water', () => {
    expect(SEA).toHaveLength(69)
    expect(isSea(12, 5)).toBe(false)
    expect(isSea(-1, 7)).toBe(false)
    expect(district(cellAt(0, 0))).toBe(0)
    expect(district(cellAt(11, 9))).toBe(8)
  })
})

describe('moving', () => {
  it('goes one cell, leaves a track and is overheard', () => {
    const { state, events } = resolveTurn(game(), [go(N), go(E)])
    expect(cellName(state.boats[0].cell)).toBe('Е-7')
    expect(state.boats[0].trail.map(cellName)).toEqual(['Е-8', 'Е-7'])
    expect(viewFor(state, 1).foe.heard).toEqual([{ t: 'course', heading: N }])
    expect(events.filter((e) => e.t === 'moved')).toHaveLength(2)
    expect(state.turn).toBe(2)
  })

  it('does not cross land, the edge or its own track', () => {
    const state = play(game('Е-8', 'А-8'), [go(E), go(E)])
    expect(way(state.boats[0], W)).toBeNull()
    expect(way(createGame([at('А-8'), at('Е-8')]).boats[0], W)).toBeNull()
    expect(way(createGame([at('Д-2'), at('Е-8')]).boats[0], N)).toBeNull()
  })

  it('without an order keeps the course, else turns, else surfaces', () => {
    const state = play(game(), [go(E), go(E)])
    expect(autopilot(state.boats[0])).toEqual({ t: 'course', heading: E })
    const stuck = game().boats[0]
    stuck.trail = SEA
    expect(autopilot(stuck)).toEqual({ t: 'surface' })
    const boxed = game()
    boxed.boats[0].trail = SEA
    const next = resolveTurn(boxed, [go(N), go(E)]).state
    expect(next.boats[0].trail).toEqual([at('Е-8')])
    expect(way(next.boats[0], N)).not.toBeNull()
  })

  it('surfacing wipes the track, mends all and tells the district', () => {
    const state = play(game(), [go(N), go(E)], [go(N), go(E)], [up, go(E)])
    const [boat] = state.boats
    expect(boat.trail).toEqual([boat.cell])
    expect(works(boat, 'torpedo') && works(boat, 'sonar') && works(boat, 'silent')).toBe(true)
    expect(boat.owed).toBeNull()
    expect(viewFor(state, 1).foe.heard.at(-1)).toEqual({ t: 'surface', district: district(boat.cell) })
    expect(boat.charge.torpedo).toBe(2)
  })

  it('a silent run goes two cells and gives no direction away', () => {
    const state = resolveTurn(armed(game(), 0), [{ ...NO_ORDER, move: { t: 'silent', heading: N } }, go(E)]).state
    expect(cellName(state.boats[0].cell)).toBe('Е-6')
    expect(state.boats[0].charge.silent).toBe(0)
    expect(viewFor(state, 1).foe.heard).toEqual([{ t: 'silent' }])
  })
})

describe('charging', () => {
  it('goes where the crew says, then where it went before', () => {
    const state = play(game(), [go(N, { charge: 'sonar' }), go(E)], [go(N), go(E)])
    expect(state.boats[0].charge).toEqual({ torpedo: 0, sonar: 2, silent: 0 })
    expect(state.boats[1].charge).toEqual({ torpedo: 2, sonar: 0, silent: 0 })
  })

  it('goes to the emptiest when that one is full', () => {
    const state = game()
    state.boats[0].charge = { torpedo: 3, sonar: 1, silent: 1 }
    expect(resolveTurn(state, [go(N), go(E)]).state.boats[0].charge).toEqual({ torpedo: 3, sonar: 1, silent: 2 })
    state.boats[0].charge = { torpedo: 3, sonar: 2, silent: 3 }
    expect(resolveTurn(state, [go(N), go(E)]).state.boats[0].charge).toEqual({ torpedo: 3, sonar: 2, silent: 3 })
  })
})

describe('valves', () => {
  it('every valve is on exactly one pipe', () => {
    for (const s of ['torpedo', 'sonar', 'silent'] as const) expect(PIPES.map((p) => p[s]).sort()).toEqual([0, 1, 2, 3])
  })

  it('one gives way a turn after the course', () => {
    const first = play(game(), [go(N), go(E)])
    expect(first.boats[0].owed).toBe(N)
    expect(works(first.boats[0], 'sonar')).toBe(true)
    const second = play(first, [go(N, { valve: 'sonar' }), go(E)])
    expect(second.boats[0].broken.sonar).toEqual([true, false, false, false])
    expect(works(second.boats[0], 'sonar')).toBe(false)
  })

  it('a pipe broken whole is mended whole', () => {
    const state = game()
    state.boats[0].broken.torpedo[N] = true
    state.boats[0].broken.sonar[E] = true
    state.boats[0].owed = S
    const { state: next, events } = resolveTurn(state, [go(N, { valve: 'silent' }), go(E)])
    expect(events).toContainEqual({ t: 'broke', by: 0, system: 'silent', heading: S, mended: true })
    expect(['torpedo', 'sonar', 'silent'].every((s) => works(next.boats[0], s as 'sonar'))).toBe(true)
  })

  it('three broken on one heading close it', () => {
    const state = game()
    for (const s of ['torpedo', 'sonar', 'silent'] as const) state.boats[0].broken[s][N] = true
    expect(jammed(state.boats[0], N)).toBe(true)
    expect(mayMove(state.boats[0], { t: 'course', heading: N })).toBe(false)
    expect(cellName(resolveTurn(state, [go(N), go(E)]).state.boats[0].cell)).toBe('Ж-8')
  })

  it('knows the last whole valve of a pipe', () => {
    const boat = game().boats[0]
    boat.broken.torpedo[N] = true
    expect(mends(boat, 'silent', S)).toBe(false)
    boat.broken.sonar[E] = true
    expect(mends(boat, 'silent', S)).toBe(true)
    expect(mends(boat, 'silent', N)).toBe(false)
    expect(mends(boat, 'sonar', E)).toBe(false)
  })

  it('left to itself spares the torpedo and mends what it can', () => {
    const [boat] = game().boats
    boat.owed = N
    expect(chooseValve(boat)).not.toBe('torpedo')
    boat.broken.sonar[E] = boat.broken.silent[S] = true
    expect(chooseValve(boat)).toBe('torpedo')
  })
})

describe('torpedoes and sonar', () => {
  it('reach four steps, not the boat itself', () => {
    expect(inRange(at('Е-8'), at('А-8'))).toBe(false)
    expect(inRange(at('Е-8'), at('Б-8'))).toBe(true)
    expect(inRange(at('Е-8'), at('Е-8'))).toBe(false)
  })

  it('hit the place before the move, and the shooter too if near', () => {
    const { state, events } = resolveTurn(armed(game('Е-8', 'Ж-8'), 0), [go(W, { act: { t: 'torpedo', cell: at('Ж-8') } }), go(E)])
    expect(state.boats.map((b) => b.hull)).toEqual([HULL - 1, HULL - 2])
    expect(events[0]).toEqual({ t: 'torpedo', by: 0, cell: at('Ж-8'), damage: [1, 2] })
    expect(cellName(state.boats[1].cell)).toBe('З-8')
    expect(state.boats[0].charge.torpedo).toBe(1)
  })

  it('without a charge or with a broken valve only the shot is lost', () => {
    const shot = go(N, { act: { t: 'torpedo', cell: at('Е-10') } })
    expect(play(game(), [shot, go(E)]).shots).toEqual([])
    const broken = armed(game(), 0)
    broken.boats[0].broken.torpedo[W] = true
    const next = play(broken, [shot, go(E)])
    expect(next.shots).toEqual([])
    expect(cellName(next.boats[0].cell)).toBe('Е-7')
  })

  it('two that sink each other draw, and nobody moves', () => {
    const state = armed(game('Е-8', 'З-8'), 0, 1)
    state.boats[0].hull = state.boats[1].hull = 1
    const next = play(state, [go(N, { act: { t: 'torpedo', cell: at('З-8') } }), go(N, { act: { t: 'torpedo', cell: at('Е-8') } })])
    expect(next.over).toEqual({ winner: null })
    expect(cellName(next.boats[0].cell)).toBe('Е-8')
    expect(resolveTurn(next, [go(N), go(N)]).state).toBe(next)
  })

  it('the one afloat wins', () => {
    const state = armed(game('Е-8', 'З-8'), 0)
    state.boats[1].hull = 2
    expect(play(state, [go(N, { act: { t: 'torpedo', cell: at('З-8') } }), go(N)]).over).toEqual({ winner: 0 })
  })

  it('a sonar tells the truth about the place after the move, to one side only', () => {
    const { state, events } = resolveTurn(armed(game(), 0), [go(N, { act: { t: 'sonar', axis: 'col' } }), go(E)])
    expect(viewFor(state, 0).foe.heard.at(-1)).toEqual({ t: 'sonar', axis: 'col', at: 2 })
    expect(eventsFor(events, 0)).toContainEqual({ t: 'sonar', by: 0, axis: 'col', at: 2 })
    expect(eventsFor(events, 1)).toContainEqual({ t: 'sonar', by: 0 })
    expect(viewFor(state, 1).me.heard.some((h) => h.t === 'sonar')).toBe(false)
  })
})

describe('what a crew may see', () => {
  it('never the place, the track or the valves of the other, until the end', () => {
    const state = armed(game(), 0, 1)
    const next = play(state, [go(N, { act: { t: 'torpedo', cell: at('Е-10') } }), { ...NO_ORDER, move: { t: 'silent', heading: E } }])
    const view = viewFor(next, 0)
    expect(Object.keys(view.foe).sort()).toEqual(['heard', 'hull'])
    expect(view.reveal).toBeNull()
    expect(view.shots[0]).not.toHaveProperty('miss')
    expect(JSON.stringify(view)).not.toContain('"miss"')
    next.over = { winner: 0 }
    expect(viewFor(next, 0).reveal!.logs[1]).toEqual(next.boats[1].log)
  })

  it('not which valve of the other broke', () => {
    const { events } = resolveTurn(play(game(), [go(N), go(E)]), [go(N), go(E)])
    expect(eventsFor(events, 0).filter((e) => e.t === 'broke')).toEqual([expect.objectContaining({ by: 0 })])
  })

  it('from turn 30, every five turns, both districts', () => {
    const state = game()
    state.turn = 30
    const next = resolveTurn(state, [go(N), go(E)])
    expect(next.events.filter((e) => e.t === 'district')).toHaveLength(2)
    expect(resolveTurn(next.state, [go(N), go(E)]).events.some((e) => e.t === 'district')).toBe(false)
  })
})
