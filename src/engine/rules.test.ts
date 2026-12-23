import { describe, expect, it } from 'vitest'
import { makeState } from './fixtures'
import { applyAction, attackDice, attackTargets, autoPlacements, defenseDice, finishTurn, forfeit, incomeFor } from './index'
import { testMap } from './testMap'
import { diceRng, seededRng } from './testRng'
import { GameError, type Action, type GameState, type PlayerId, type Rng } from './types'

const act = (s: GameState, a: Action, rng: Rng = seededRng(1), player: PlayerId = s.current) => applyAction(testMap, s, player, a, rng)

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object') Object.values(o).forEach(deepFreeze)
  return Object.freeze(o)
}

describe('attack', () => {
  it('a tie fails and leaves the attacker 1 unit', () => {
    const s = makeState({ r0c0: [0, 2], r0c1: [1, 1] })
    const { state, events } = act(s, { t: 'attack', from: 'r0c0', to: 'r0c1' }, diceRng(3, 3, 6))
    expect(state.cells.r0c0).toEqual({ owner: 0, units: 1 })
    expect(state.cells.r0c1).toEqual({ owner: 1, units: 1 })
    expect(state.captured).toBe(false)
    expect(events).toEqual([
      { t: 'attack', player: 0, from: 'r0c0', to: 'r0c1', attack: [3, 3], defense: [6], success: false, moved: 0, airborne: false },
    ])
  })

  it('success moves all but one', () => {
    const s = makeState({ r0c0: [0, 3] })
    const { state } = act(s, { t: 'attack', from: 'r0c0', to: 'r0c1' }, diceRng(6, 6, 6, 1))
    expect(state.cells.r0c0).toEqual({ owner: 0, units: 1 })
    expect(state.cells.r0c1).toEqual({ owner: 0, units: 2 })
    expect(state.captured).toBe(true)
  })

  it('units above the target cap stay behind', () => {
    const s = makeState({ r1c1: [0, 5] })
    const { state, events } = act(s, { t: 'attack', from: 'r1c1', to: 'r2c1' }, diceRng(6, 6, 6, 6, 6, 1))
    expect(state.cells.r2c1).toEqual({ owner: 0, units: 2 })
    expect(state.cells.r1c1).toEqual({ owner: 0, units: 3 })
    expect(events[0]).toMatchObject({ success: true, moved: 2 })
  })

  it('lists targets and dice', () => {
    const s = makeState({ r0c1: [0, 2], r1c0: [1, 2] })
    expect(attackTargets(testMap, s, 'r0c0').sort()).toEqual(['r1c0'])
    expect(attackTargets(testMap, s, 'r0c0', true).sort()).toEqual(['r0c2', 'r1c1', 'r2c0'])
    expect(attackTargets(testMap, s, 'r0c2')).toEqual([]) // neutral cell cannot attack
    expect(attackDice(s, 'r0c0')).toBe(3)
    expect(attackDice({ ...s, assault: true }, 'r0c0')).toBe(4)
    expect(defenseDice(s, 'r3c3')).toBe(4) // own capital
    expect(defenseDice({ ...s, fortified: [null, 'r3c3'] }, 'r3c3')).toBe(5)
    expect(defenseDice(s, 'r0c2')).toBe(1)
  })

  it('gives no capital bonus to the conqueror', () => {
    const s = makeState({ r3c3: [0, 3], r2c2: [1, 1] })
    expect(defenseDice(s, 'r3c3')).toBe(3)
  })

  it('claims a capital once, drawing a card immediately', () => {
    const s = makeState({ r3c2: [0, 5], r2c2: [1, 1] })
    const win = act(s, { t: 'attack', from: 'r3c2', to: 'r3c3' }, diceRng(6, 6, 6, 6, 6, 1, 1, 1, 1, 4))
    expect(win.state.capitalClaimed).toEqual([false, true])
    expect(win.state.hands[0]).toHaveLength(1)
    expect(win.events[1]).toEqual({ t: 'draw', player: 0, card: win.state.hands[0][0] })

    const again = act({ ...s, capitalClaimed: [false, true] }, { t: 'attack', from: 'r3c2', to: 'r3c3' }, diceRng(6, 6, 6, 6, 6, 1, 1, 1, 1))
    expect(again.state.hands[0]).toEqual([])
    const full = act({ ...s, hands: [['assault', 'assault', 'assault'], []] }, { t: 'attack', from: 'r3c2', to: 'r3c3' }, diceRng(6, 6, 6, 6, 6, 1, 1, 1, 1))
    expect(full.state.hands[0]).toHaveLength(3)
    expect(full.state.capitalClaimed).toEqual([false, true])
  })
})

describe('illegal moves', () => {
  const base = () => makeState({ r0c0: [0, 3], r0c1: [0, 3], r1c0: [0, 1], r0c2: [1, 2], r1c1: [1, 1] })
  const reinforcing = () => ({ ...base(), phase: 'reinforce' as const, reinforcements: 3 })
  const withCard = (card: GameState['hands'][0][0], patch: Partial<GameState> = {}) => ({ ...base(), hands: [[card], []] as GameState['hands'], ...patch })

  const cases: [string, GameState, Action, PlayerId?][] = [
    ['out of turn', base(), { t: 'endAttack' }, 1],
    ['after the game', { ...base(), phase: 'over', winner: 1 }, { t: 'endAttack' }],
    ['resign after the game', { ...base(), phase: 'over', winner: 1 }, { t: 'resign' }],
    ['unknown action', base(), { t: 'nope' } as unknown as Action],
    ['attack from a foreign cell', base(), { t: 'attack', from: 'r0c2', to: 'r0c3' }],
    ['attack own cell', base(), { t: 'attack', from: 'r0c0', to: 'r0c1' }],
    ['attack with 1 unit', base(), { t: 'attack', from: 'r1c0', to: 'r2c0' }],
    ['attack a distant cell', base(), { t: 'attack', from: 'r0c0', to: 'r3c3' }],
    ['attack an unknown cell', base(), { t: 'attack', from: 'r0c0', to: 'constructor' }],
    ['attack in maneuver', { ...base(), phase: 'maneuver' }, { t: 'attack', from: 'r0c1', to: 'r0c2' }],
    ['end attack twice', { ...base(), phase: 'maneuver' }, { t: 'endAttack' }],
    ['maneuver during attack', base(), { t: 'maneuver', from: 'r0c0', to: 'r0c1', count: 1 }],
    ['skip during attack', base(), { t: 'skipManeuver' }],
    ['maneuver everything', { ...base(), phase: 'maneuver' }, { t: 'maneuver', from: 'r0c0', to: 'r1c0', count: 3 }],
    ['maneuver zero', { ...base(), phase: 'maneuver' }, { t: 'maneuver', from: 'r0c0', to: 'r1c0', count: 0 }],
    ['maneuver a fraction', { ...base(), phase: 'maneuver' }, { t: 'maneuver', from: 'r0c0', to: 'r1c0', count: 1.5 }],
    ['maneuver over cap', { ...base(), phase: 'maneuver' }, { t: 'maneuver', from: 'r0c0', to: 'r0c1', count: 1 }],
    ['maneuver to a foreign cell', { ...base(), phase: 'maneuver' }, { t: 'maneuver', from: 'r0c1', to: 'r0c2', count: 1 }],
    ['maneuver to a distant cell', { ...makeState({ r2c2: [0, 2] }), phase: 'maneuver' }, { t: 'maneuver', from: 'r0c0', to: 'r2c2', count: 1 }],
    ['reinforce during attack', base(), { t: 'reinforce', placements: {} }],
    ['reinforce above what is available', { ...reinforcing(), reinforcements: 1 }, { t: 'reinforce', placements: { r0c0: 1, r1c0: 1 } }],
    ['reinforce over cap', reinforcing(), { t: 'reinforce', placements: { r0c1: 1 } }],
    ['reinforce a foreign cell', reinforcing(), { t: 'reinforce', placements: { r0c2: 1 } }],
    ['reinforce negative', reinforcing(), { t: 'reinforce', placements: { r0c0: -1, r1c0: 2 } }],
    ['reinforce without placements', reinforcing(), { t: 'reinforce' } as unknown as Action],
    ['pick outside draw', base(), { t: 'pickCard', index: 0 }],
    ['pick a bad index', { ...base(), phase: 'draw', drawChoice: ['assault', 'retreat'] }, { t: 'pickCard', index: 2 }],
    ['card not in hand', base(), { t: 'card', card: 'assault' }],
    ['second card', withCard('assault', { cardPlayed: true }), { t: 'card', card: 'assault' }],
    ['assault in maneuver', withCard('assault', { phase: 'maneuver' }), { t: 'card', card: 'assault' }],
    ['retreat in reinforce', withCard('retreat', { phase: 'reinforce' }), { t: 'card', card: 'retreat' }],
    ['airborne in maneuver', withCard('airborne', { phase: 'maneuver' }), { t: 'card', card: 'airborne', from: 'r0c1', target: 'r2c1' }],
    ['airborne to a neighbour', withCard('airborne'), { t: 'card', card: 'airborne', from: 'r0c1', target: 'r0c2' }],
    ['airborne too far', withCard('airborne'), { t: 'card', card: 'airborne', from: 'r0c1', target: 'r3c2' }],
    ['airborne with 1 unit', withCard('airborne'), { t: 'card', card: 'airborne', from: 'r1c0', target: 'r2c1' }],
    ['airborne without target', withCard('airborne'), { t: 'card', card: 'airborne', from: 'r0c1' }],
    ['sabotage in reinforce', withCard('sabotage', { phase: 'reinforce' }), { t: 'card', card: 'sabotage', target: 'r0c2' }],
    ['sabotage own', withCard('sabotage'), { t: 'card', card: 'sabotage', target: 'r0c0' }],
    ['sabotage neutral', withCard('sabotage'), { t: 'card', card: 'sabotage', target: 'r2c2' }],
    ['sabotage 1 unit', withCard('sabotage'), { t: 'card', card: 'sabotage', target: 'r1c1' }],
    ['fortify a foreign cell', withCard('fortify'), { t: 'card', card: 'fortify', target: 'r0c2' }],
    ['fortify in draw', withCard('fortify', { phase: 'draw' }), { t: 'card', card: 'fortify', target: 'r0c0' }],
    ['mobilize in draw', withCard('mobilize', { phase: 'draw' }), { t: 'card', card: 'mobilize' }],
  ]

  it.each(cases)('%s', (_name, s, a, player) => {
    const frozen = deepFreeze(structuredClone(s))
    expect(() => act(frozen, a, seededRng(1), player)).toThrow(GameError)
    expect(frozen).toEqual(s)
  })
})

describe('maneuver and reinforcement', () => {
  it('maneuvers once and computes reinforcements', () => {
    const s = makeState({ r0c1: [0, 1] }, { phase: 'maneuver' })
    const { state, events } = act(s, { t: 'maneuver', from: 'r0c0', to: 'r0c1', count: 2 })
    expect(state.cells.r0c0.units).toBe(1)
    expect(state.cells.r0c1.units).toBe(3)
    expect(state.phase).toBe('reinforce')
    expect(state.reinforcements).toBe(1)
    expect(events).toEqual([{ t: 'maneuver', player: 0, from: 'r0c0', to: 'r0c1', count: 2 }])
  })

  it('ending the attack expires assault and retreat', () => {
    const { state } = act(makeState({}, { assault: true, retreat: true }), { t: 'endAttack' })
    expect(state).toMatchObject({ phase: 'maneuver', assault: false, retreat: false })
  })

  it('income is half the territories rounded up, plus regions, minus 2 without capital, at least 1', () => {
    expect(incomeFor(testMap, makeState(), 0)).toBe(1)
    const three = makeState({ r0c1: [0, 1], r1c0: [0, 1] })
    expect(incomeFor(testMap, three, 0)).toBe(2)
    const region = makeState({ r0c1: [0, 1], r1c0: [0, 1], r1c1: [0, 1] })
    expect(incomeFor(testMap, region, 0)).toBe(4) // 2 + NW bonus 2
    const lost = makeState({ r0c0: [1, 1], r0c1: [0, 1], r2c0: [0, 1], r2c1: [0, 1], r3c0: [0, 1], r3c1: [0, 1] })
    expect(incomeFor(testMap, lost, 0)).toBe(2) // 3 + SW bonus 1 - 2
    expect(incomeFor(testMap, makeState({ r0c0: [1, 1], r0c1: [0, 1] }), 0)).toBe(1)
  })

  it('places reinforcements and ends the turn', () => {
    const s = makeState({ r0c1: [0, 1] }, { phase: 'reinforce', reinforcements: 2 })
    const { state, events } = act(s, { t: 'reinforce', placements: { r0c1: 2, r0c0: 0 } })
    expect(state.cells.r0c1.units).toBe(3)
    expect(state).toMatchObject({ current: 1, round: 1, phase: 'attack', reinforcements: 0 })
    expect(events).toEqual([
      { t: 'reinforce', player: 0, placements: { r0c1: 2 } },
      { t: 'turn', player: 1, round: 1 },
    ])
  })

  it('a turn with no free room can still be finished', () => {
    const s = makeState({ r0c0: [0, 4] }, { phase: 'reinforce', reinforcements: 1 })
    expect(autoPlacements(testMap, s, 0)).toEqual({})
    expect(act(s, { t: 'reinforce', placements: {} }).state.current).toBe(1)
    expect(finishTurn(testMap, s, seededRng(1)).state.current).toBe(1)
  })

  it('auto placement respects caps and favours the front', () => {
    const s = makeState({ r0c0: [0, 4], r0c1: [0, 1], r1c0: [0, 1] }, { phase: 'reinforce', reinforcements: 10 })
    expect(autoPlacements(testMap, s, 0)).toEqual({ r0c1: 2, r1c0: 1 })
    const inner = makeState({ r0c1: [0, 1], r1c0: [0, 1] }, { phase: 'reinforce', reinforcements: 2 })
    expect(autoPlacements(testMap, inner, 0)).toEqual({ r0c1: 1, r1c0: 1 })
    expect(autoPlacements(testMap, inner, 1)).toEqual({})
  })
})

describe('cards', () => {
  const hand = (card: GameState['hands'][0][0], cells: Parameters<typeof makeState>[0] = {}, patch: Partial<GameState> = {}) =>
    makeState(cells, { hands: [[card], []], ...patch })

  it('assault adds a die to the next attack only', () => {
    const s = hand('assault', { r0c0: [0, 2] })
    const played = act(s, { t: 'card', card: 'assault' })
    expect(played.state).toMatchObject({ assault: true, cardPlayed: true, hands: [[], []] })
    expect(played.events).toEqual([{ t: 'card', player: 0, card: 'assault' }])
    const hit = act(played.state, { t: 'attack', from: 'r0c0', to: 'r0c1' }, diceRng(2, 2, 2, 5))
    expect(hit.events[0]).toMatchObject({ attack: [2, 2, 2], success: true })
    expect(hit.state.assault).toBe(false)
  })

  it('airborne attacks two steps away', () => {
    const s = hand('airborne', { r0c0: [0, 3] })
    const { state, events } = act(s, { t: 'card', card: 'airborne', from: 'r0c0', target: 'r1c1' }, diceRng(6, 6, 6, 1))
    expect(state.cells.r1c1).toEqual({ owner: 0, units: 2 })
    expect(state.cells.r0c0.units).toBe(1)
    expect(events[0]).toEqual({ t: 'card', player: 0, card: 'airborne', target: 'r1c1' })
    expect(events[1]).toMatchObject({ t: 'attack', airborne: true, success: true })
  })

  it('fortify adds defence until the start of your next turn', () => {
    let s = act(hand('fortify', {}, { phase: 'maneuver' }), { t: 'card', card: 'fortify', target: 'r0c0' }).state
    expect(defenseDice(s, 'r0c0')).toBe(5) // 3 + capital + fortify
    s = finishTurn(testMap, s, seededRng(1)).state
    expect(s.current).toBe(1)
    expect(s.fortified[0]).toBe('r0c0')
    s = finishTurn(testMap, s, seededRng(2)).state
    expect(s.current).toBe(0)
    expect(s.fortified[0]).toBeNull()
  })

  it('sabotage removes one unit anywhere', () => {
    const { state } = act(hand('sabotage', {}, { phase: 'maneuver' }), { t: 'card', card: 'sabotage', target: 'r3c3' })
    expect(state.cells.r3c3).toEqual({ owner: 1, units: 2 })
  })

  it('mobilize adds 2 to this turn', () => {
    let s = act(hand('mobilize'), { t: 'card', card: 'mobilize' }).state
    expect(s.reinforcements).toBe(0)
    s = act(act(s, { t: 'endAttack' }).state, { t: 'skipManeuver' }).state
    expect(s.reinforcements).toBe(3)
    const late = hand('mobilize', {}, { phase: 'reinforce', reinforcements: 1 })
    expect(act(late, { t: 'card', card: 'mobilize' }).state.reinforcements).toBe(3)
  })

  it('retreat keeps half, rounded up, after a failed attack', () => {
    const s = act(hand('retreat', { r1c1: [0, 5] }), { t: 'card', card: 'retreat' }).state
    const lost = act(s, { t: 'attack', from: 'r1c1', to: 'r1c2' }, diceRng(1, 1, 1, 1, 1, 6))
    expect(lost.state.cells.r1c1.units).toBe(3)
    expect(lost.state.retreat).toBe(false)
  })
})

describe('end of turn draw', () => {
  const ahead = { r0c1: [0, 1], r1c0: [0, 1] } as const
  const reinforce = (cells: Parameters<typeof makeState>[0], patch: Partial<GameState> = {}) =>
    makeState(cells, { phase: 'reinforce', captured: true, ...patch })

  it('gives a random card after a capture', () => {
    const { state, events } = act(reinforce({ r0c1: [...ahead.r0c1] }), { t: 'reinforce', placements: {} })
    expect(state.hands[0]).toHaveLength(1)
    expect(state.current).toBe(1)
    expect(events).toContainEqual({ t: 'draw', player: 0, card: state.hands[0][0] })
  })

  it('gives nothing without a capture or with a full hand', () => {
    expect(act(reinforce({}, { captured: false }), { t: 'reinforce', placements: {} }).state.hands[0]).toEqual([])
    const full = act(reinforce({ r3c2: [1, 1] }, { hands: [['assault', 'assault', 'assault'], []] }), { t: 'reinforce', placements: {} }).state
    expect(full.hands[0]).toHaveLength(3)
    expect(full).toMatchObject({ current: 1, drawChoice: null })
  })

  it('lets the player behind on territories choose one of two', () => {
    const s = act(reinforce({ r3c2: [1, 1] }), { t: 'reinforce', placements: {} }).state
    expect(s).toMatchObject({ phase: 'draw', current: 0, reinforcements: 0 })
    expect(s.drawChoice).toHaveLength(2)
    expect(s.drawChoice![0]).not.toBe(s.drawChoice![1])
    const { state, events } = act(s, { t: 'pickCard', index: 1 })
    expect(state.hands[0]).toEqual([s.drawChoice![1]])
    expect(state).toMatchObject({ current: 1, phase: 'attack', drawChoice: null })
    expect(events[0]).toEqual({ t: 'draw', player: 0, card: s.drawChoice![1] })
  })
})

describe('end of game', () => {
  it('eliminating the opponent wins at once', () => {
    const s = makeState({ r3c3: [null, 1], r0c1: [1, 1] })
    const { state, events } = act(s, { t: 'attack', from: 'r0c0', to: 'r0c1' }, diceRng(6, 6, 6, 1))
    expect(state).toMatchObject({ phase: 'over', winner: 0, endReason: 'elimination' })
    expect(events.at(-1)).toEqual({ t: 'over', winner: 0 })
  })

  const last = (cells: Parameters<typeof makeState>[0]) => makeState(cells, { round: 10, current: 1, phase: 'reinforce' })
  const end = (s: GameState) => act(s, { t: 'reinforce', placements: {} }).state

  it('round counts up after the second player', () => {
    expect(end({ ...last({}), round: 3 })).toMatchObject({ round: 4, current: 0, phase: 'attack' })
    expect(end({ ...last({}), first: 1 })).toMatchObject({ round: 10, current: 0, phase: 'attack' })
  })

  it.each([
    ['more territories', { r0c1: [0, 1] as [0, number] }, 0],
    ['more units on equal territories', { r3c3: [1, 4] as [1, number] }, 1],
    ['a draw', {}, 'draw'],
  ])('after round 10: %s', (_n, cells, winner) => {
    const s = end(last(cells))
    expect(s).toMatchObject({ phase: 'over', winner, endReason: 'rounds', round: 10 })
  })

  it('resign and forfeit', () => {
    const { state, events } = act(makeState(), { t: 'resign' }, seededRng(1), 1) // not their turn
    expect(state).toMatchObject({ phase: 'over', winner: 0, endReason: 'resign' })
    expect(events).toEqual([{ t: 'over', winner: 0 }])
    const s = makeState()
    expect(forfeit(s, 0, 'timeout')).toMatchObject({ phase: 'over', winner: 1, endReason: 'timeout' })
    expect(s.phase).toBe('attack')
    expect(forfeit(state, 0, 'timeout')).toEqual(state)
  })
})

describe('finishTurn', () => {
  it.each(['attack', 'maneuver', 'reinforce', 'draw'] as const)('passes the turn from %s', (phase) => {
    const s = makeState({}, { phase, reinforcements: phase === 'reinforce' ? 1 : 0, drawChoice: phase === 'draw' ? ['assault', 'retreat'] : null })
    const frozen = deepFreeze(structuredClone(s))
    const { state, events } = finishTurn(testMap, frozen, seededRng(5))
    expect(state).toMatchObject({ current: 1, phase: 'attack' })
    expect(events.at(-1)).toEqual({ t: 'turn', player: 1, round: 1 })
    if (phase === 'draw') expect(state.hands[0]).toHaveLength(1)
    else if (phase !== 'reinforce') expect(state.cells.r0c0.units).toBe(4)
  })

  it('does nothing once the game is over', () => {
    const s = makeState({}, { phase: 'over', winner: 1 })
    expect(finishTurn(testMap, s, seededRng(1))).toEqual({ state: s, events: [] })
  })
})
