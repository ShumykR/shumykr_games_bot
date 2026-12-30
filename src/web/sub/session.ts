/** A match against the computer: the rules run in the browser. A match by link will offer the same `SubSession`. */
import type { Rng } from '../../engine/types'
import { decide, type Level } from '../../sub/bot'
import { createGame, eventsFor, NO_ORDER, resolveTurn, TURN_MS, viewFor } from '../../sub/rules'
import { SEA } from '../../sub/sea'
import type { Cell, Order, Side, SubEvent, SubState, SubView } from '../../sub/types'
import { read, write } from '../storage'

export interface SubUpdate {
  view: SubView | null // null: the crew is choosing where to start
  events: SubEvent[] // of the turn just played
  endsAt: number | null
}

export interface SubSession {
  watch(fn: (update: SubUpdate) => void): () => void
  place(cell: Cell): void
  /** What is chosen so far; with `ready` it is final. */
  put(order: Order, ready: boolean): void
  stop(): void
}

export interface LocalOptions {
  level: Level
  timer: boolean
}

const HUMAN: Side = 0
const KEY = 'sub.local'
const VERSION = 1
/** The turn is shown for a moment before its clock starts. */
export const SHOW_MS = 2500

interface Saved extends LocalOptions {
  v: number
  state: SubState
}

export function savedMatch(): Saved | null {
  try {
    const saved = JSON.parse(read(KEY) ?? 'null') as Saved | null
    return saved?.v === VERSION && !saved.state.over ? saved : null
  } catch {
    return null
  }
}

export class LocalSub implements SubSession {
  private readonly listeners = new Set<(update: SubUpdate) => void>()
  private state: SubState | null
  private events: SubEvent[] = []
  private draft = NO_ORDER
  private endsAt: number | null = null
  private clock: ReturnType<typeof setTimeout> | null = null

  constructor(
    readonly options: LocalOptions,
    saved: SubState | null = null,
    private readonly rng: Rng = Math.random,
  ) {
    this.state = saved
  }

  watch(fn: (update: SubUpdate) => void): () => void {
    this.listeners.add(fn)
    if (this.state && this.endsAt === null) this.wind(0)
    fn(this.update())
    return () => void this.listeners.delete(fn)
  }

  place(cell: Cell): void {
    if (this.state) return
    this.state = createGame([cell, SEA[Math.floor(this.rng() * SEA.length)]])
    this.changed(0)
  }

  put(order: Order, ready: boolean): void {
    this.draft = order
    if (ready) this.play()
  }

  stop(): void {
    if (this.clock) clearTimeout(this.clock)
    this.clock = this.endsAt = null
  }

  private play(): void {
    if (!this.state || this.state.over) return
    const answer = decide(viewFor(this.state, 1), this.options.level, this.rng)
    const { state, events } = resolveTurn(this.state, [this.draft, answer])
    this.state = state
    this.events = eventsFor(events, HUMAN)
    this.draft = NO_ORDER
    this.changed(SHOW_MS)
  }

  private changed(pause: number): void {
    const { state } = this
    const saved: Saved = { v: VERSION, ...this.options, state: state! }
    write(KEY, state!.over ? null : JSON.stringify(saved))
    this.stop()
    this.wind(pause)
    const update = this.update()
    for (const fn of this.listeners) fn(update)
  }

  private wind(pause: number): void {
    if (!this.options.timer || this.state?.over) return
    this.endsAt = Date.now() + TURN_MS + pause
    this.clock = setTimeout(() => this.play(), TURN_MS + pause)
  }

  private update(): SubUpdate {
    return { view: this.state && viewFor(this.state, HUMAN), events: this.events, endsAt: this.endsAt }
  }
}
