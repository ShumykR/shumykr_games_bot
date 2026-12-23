/**
 * Plays what happened, in order, between the board the player last saw and the one the server sent.
 * The queue only decides what is on screen: moves are always made against the newest state.
 */
import type { GameEvent, GameView, PlayerId } from '../../engine/types'

/** The screen is never further behind the server than this. */
export const LAG_MS = 4000
/** Stages that would be shorter than this share of their length are not worth showing. */
const MIN_SCALE = 0.25
/** How much faster things move for every update already waiting. */
const HASTE = 0.45

export type AttackEvent = Extract<GameEvent, { t: 'attack' }>
type CardEvent = Extract<GameEvent, { t: 'card' }>

export type Fx =
  | { kind: 'dice'; event: AttackEvent; defender: PlayerId | null }
  | { kind: 'travel'; player: PlayerId; from: string; to: string; count: number; airborne: boolean }
  | { kind: 'capture'; player: PlayerId; from: string; to: string; old: PlayerId | null; capital: boolean }
  | { kind: 'repel'; to: string }
  | { kind: 'arrive'; to: string }
  | { kind: 'reinforce'; player: PlayerId; placements: Record<string, number> }
  | { kind: 'card'; player: PlayerId; card: CardEvent['card']; target: string }

export interface Stage {
  ms: number
  view: GameView
  fx: Fx
}

export interface Frame {
  view: GameView
  /** The stage being shown; `ms` is how long it lasts, `id` tells one from the next. */
  fx: (Fx & { ms: number; id: number }) | null
  idle: boolean
}

const DICE_MS = 1700
const TRAVEL_MS = 420
const AIRBORNE_MS = 600
const CAPTURE_MS = 600
const CAPITAL_MS = 1700
const ARRIVE_MS = 280
const POP_MS = 700

export function stagesFor(before: GameView, after: GameView, events: GameEvent[], reduced: boolean): Stage[] {
  const stages: Stage[] = []
  const add = (ms: number, view: GameView, fx: Fx) => stages.push({ ms, view, fx })
  for (const e of events) {
    if (e.t === 'attack') {
      const defender = before.cells[e.to].owner
      const capital = e.success && before.capitals.includes(e.to)
      add(DICE_MS, before, { kind: 'dice', event: e, defender })
      if (!reduced) {
        const count = e.success ? e.moved : before.cells[e.from].units - 1
        add(e.airborne ? AIRBORNE_MS : TRAVEL_MS, before, { kind: 'travel', player: e.player, from: e.from, to: e.to, count, airborne: e.airborne })
      }
      if (e.success && (!reduced || capital)) {
        add(capital ? CAPITAL_MS : CAPTURE_MS, after, { kind: 'capture', player: e.player, from: e.from, to: e.to, old: defender, capital })
      } else if (!e.success && !reduced) add(CAPTURE_MS, after, { kind: 'repel', to: e.to })
    } else if (reduced) {
      continue
    } else if (e.t === 'maneuver') {
      add(TRAVEL_MS, before, { kind: 'travel', player: e.player, from: e.from, to: e.to, count: e.count, airborne: false })
      add(ARRIVE_MS, after, { kind: 'arrive', to: e.to })
    } else if (e.t === 'reinforce' && Object.keys(e.placements).length) {
      add(POP_MS, after, { kind: 'reinforce', player: e.player, placements: e.placements })
    } else if (e.t === 'card' && e.target && e.card !== 'airborne') {
      add(POP_MS, after, { kind: 'card', player: e.player, card: e.card, target: e.target })
    }
  }
  return stages
}

interface Item {
  stages: Stage[]
  view: GameView
  at: number
}

export class Playback {
  private queue: Item[] = []
  private latest: GameView | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private shown = 0
  /** The stage on screen only shows off a board that is already current. */
  private aftermath = false

  constructor(
    private readonly show: (frame: Frame) => void,
    private readonly reduced: () => boolean,
  ) {}

  /** A new state from the server, with what led to it. */
  push(view: GameView, events: GameEvent[]): void {
    const stages = this.latest ? stagesFor(this.latest, view, events, this.reduced()) : []
    this.latest = view
    if (!this.queue.length && this.timer === null && !stages.length) return this.settle()
    this.queue.push({ stages, view, at: Date.now() })
    // A newer move does not wait for that: its dice come at once.
    if (this.timer !== null && stages.length && this.aftermath) this.stop()
    if (this.timer === null) this.next()
  }

  /** Ends the stage on screen, as a tap on the dice does. */
  skip(): void {
    if (this.timer === null) return
    this.stop()
    this.next()
  }

  /** Straight to the newest state. */
  flush(): void {
    this.stop()
    this.queue = []
    if (this.latest) this.settle()
  }

  stop(): void {
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
  }

  private settle(): void {
    this.show({ view: this.latest!, fx: null, idle: true })
  }

  private next(): void {
    this.timer = null
    while (this.queue.length && !this.queue[0].stages.length) this.queue.shift()
    if (!this.queue.length) return this.settle()

    // Fit what is left into the time left, and hurry when updates pile up.
    const newest = this.queue[this.queue.length - 1].at
    const total = this.queue.reduce((sum, item) => sum + item.stages.reduce((a, s) => a + s.ms, 0), 0)
    const budget = newest + LAG_MS - Date.now()
    const scale = Math.min(1 / (1 + HASTE * (this.queue.length - 1)), budget / total)
    if (scale < MIN_SCALE) return this.flush()

    const stage = this.queue[0].stages.shift()!
    const { fx } = stage
    this.aftermath = !this.queue[0].stages.length && fx.kind !== 'dice' && !(fx.kind === 'capture' && fx.capital)
    const ms = Math.round(stage.ms * scale)
    this.show({ view: stage.view, fx: { ...stage.fx, ms, id: ++this.shown }, idle: false })
    this.timer = setTimeout(() => this.next(), ms)
  }
}
