import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createGame } from '../../engine/setup'
import { testMap } from '../../engine/testMap'
import { seededRng } from '../../engine/testRng'
import type { GameEvent, GameView } from '../../engine/types'
import { viewFor } from '../../engine/view'
import { LAG_MS, Playback, stagesFor, type Frame } from './playback'

const base = viewFor(createGame(testMap, seededRng(1), 0), 0)
const withUnits = (units: number): GameView => ({ ...base, cells: { ...base.cells, r0c0: { owner: 0, units } } })
const plain = Object.keys(base.cells).find((id) => !base.capitals.includes(id) && id !== 'r0c0')!
const attack = (success: boolean, to = plain): GameEvent => ({ t: 'attack', player: 1, from: 'r0c0', to, attack: [6], defense: [1], success, moved: success ? 1 : 0, airborne: false })

describe('stages of an update', () => {
  it('shows the dice and the march on the old board, the capture on the new one', () => {
    const stages = stagesFor(withUnits(3), withUnits(1), [attack(true)], false)
    expect(stages.map((s) => s.fx?.kind)).toEqual(['dice', 'travel', 'capture'])
    expect(stages.map((s) => s.view.cells.r0c0.units)).toEqual([3, 3, 1])
    expect(stagesFor(withUnits(3), withUnits(1), [attack(false)], false).map((s) => s.fx?.kind)).toEqual(['dice', 'travel', 'repel'])
  })

  it('marks the loss of a capital', () => {
    const [, , capture] = stagesFor(base, base, [attack(true, base.capitals[0])], false)
    expect(capture.fx).toMatchObject({ kind: 'capture', capital: true })
  })

  it('animates maneuvers, reinforcements and targeted cards', () => {
    const kinds = (e: GameEvent) => stagesFor(base, base, [e], false).map((s) => s.fx?.kind)
    expect(kinds({ t: 'maneuver', player: 1, from: 'r0c0', to: 'r0c1', count: 2 })).toEqual(['travel', 'arrive'])
    expect(kinds({ t: 'reinforce', player: 1, placements: { r0c0: 2 } })).toEqual(['reinforce'])
    expect(kinds({ t: 'card', player: 1, card: 'sabotage', target: 'r0c0' })).toEqual(['card'])
    expect(kinds({ t: 'turn', player: 0, round: 2 })).toEqual([])
  })

  it('without motion keeps only what is read: the dice and a lost capital', () => {
    expect(stagesFor(base, base, [attack(true)], true).map((s) => s.fx?.kind)).toEqual(['dice'])
    expect(stagesFor(base, base, [attack(true, base.capitals[0])], true).map((s) => s.fx?.kind)).toEqual(['dice', 'capture'])
    expect(stagesFor(base, base, [{ t: 'reinforce', player: 1, placements: { r0c0: 2 } }], true)).toEqual([])
  })
})

describe('the queue', () => {
  let frames: Frame[]
  let playback: Playback
  const last = () => frames[frames.length - 1]
  const push = (units: number, events: GameEvent[] = [attack(true)]) => playback.push(withUnits(units), events)

  beforeEach(() => {
    vi.useFakeTimers()
    frames = []
    playback = new Playback((f) => frames.push(f), () => false)
    playback.push(withUnits(9), [])
  })
  afterEach(() => vi.useRealTimers())

  it('shows an update without events at once', () => {
    expect(last()).toMatchObject({ fx: null, idle: true })
    expect(last().view.cells.r0c0.units).toBe(9)
  })

  it('plays updates in order and ends on the newest', () => {
    push(5)
    push(4)
    vi.runAllTimers()
    const units = frames.map((f) => f.view.cells.r0c0.units)
    expect(units).toEqual([...units].sort((a, b) => b - a))
    expect(last()).toMatchObject({ fx: null, idle: true })
    expect(last().view.cells.r0c0.units).toBe(4)
  })

  it(`is never more than ${LAG_MS} ms behind, however much piles up`, () => {
    for (let i = 8; i > 2; i--) push(i)
    vi.advanceTimersByTime(LAG_MS)
    expect(last()).toMatchObject({ idle: true })
    expect(last().view.cells.r0c0.units).toBe(3)
  })

  it('plays a lone attack at full length, even the longest one', () => {
    const event = { ...attack(true, base.capitals[0]), airborne: true } as GameEvent
    const full = stagesFor(withUnits(9), withUnits(5), [event], false).map((s) => s.ms)
    push(5, [event])
    vi.runAllTimers()
    expect(frames.flatMap((f) => (f.fx ? [f.fx.ms] : []))).toEqual(full)
  })

  it('speeds up when a second update arrives', () => {
    push(5)
    const alone = last().fx!.ms
    playback.flush()
    push(5)
    push(4)
    playback.skip()
    expect(last().fx!.ms).toBeLessThan(300)
    expect(alone).toBeGreaterThan(last().fx!.ms)
  })

  it('skips a stage on a tap and everything on flush', () => {
    push(5)
    expect(last().fx?.kind).toBe('dice')
    playback.skip()
    expect(last().fx?.kind).toBe('travel')
    push(4)
    playback.flush()
    expect(last()).toMatchObject({ fx: null, idle: true })
    expect(last().view.cells.r0c0.units).toBe(4)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('cuts the aftermath short when the next move arrives, so its dice come at once', () => {
    push(5)
    playback.skip()
    playback.skip()
    expect(last().fx?.kind).toBe('capture')
    push(4)
    expect(last().fx?.kind).toBe('dice')
  })

  it('lets a lost capital be seen whatever arrives', () => {
    push(5, [attack(true, base.capitals[0])])
    playback.skip()
    playback.skip()
    push(4)
    expect(last().fx).toMatchObject({ kind: 'capture', capital: true })
  })
})
