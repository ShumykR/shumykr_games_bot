import { applyAction, createGame, eventsFor, finishTurn, viewFor } from '../../engine'
import { seededRng } from '../../engine/testRng'
import { GameError, type Action, type CardType, type GameEvent, type GameState, type GameView, type MapDef, type MapId, type PlayerId, type Rng } from '../../engine/types'
import { getMap } from '../../maps'
import type { Emote, Profile, RoomSnapshot } from '../../shared/protocol'
import { countAttacks, emptyTallies } from './tally'
import type { MatchSession, SessionUpdate } from './types'

export type OpponentPolicy = (map: MapDef, view: GameView, rng: Rng) => Action

export interface LocalOptions {
  seed?: number
  first?: PlayerId
  opponent?: Profile
  /** Cards the player starts with, for a staged match. */
  hand?: CardType[]
}

const HUMAN: PlayerId = 0
const BOT: PlayerId = 1
const MOVE_DELAY = 1000
/** Longer after an attack: its dice, march and capture play in full before the next move (see playback.ts). */
const AFTER_ATTACK_DELAY = 2900
/** A policy that never ends its turn is cut off here. */
const MAX_MOVES_PER_TURN = 60

/** A match against the computer, with the rules running in the browser. */
export class LocalSession implements MatchSession {
  private readonly map: MapDef
  private readonly rng: Rng
  private readonly players: [Profile, Profile]
  private readonly listeners = new Set<(u: SessionUpdate) => void>()
  private state: GameState
  private version = 0
  private timer: ReturnType<typeof setTimeout> | null = null
  private delay = MOVE_DELAY
  private moves = 0
  private tallies = emptyTallies()

  constructor(
    mapId: MapId,
    profile: Profile,
    private readonly policy: OpponentPolicy,
    private readonly options: LocalOptions = {},
  ) {
    this.map = getMap(mapId)
    this.rng = seededRng(options.seed ?? Math.floor(Math.random() * 2 ** 32))
    this.players = [profile, options.opponent ?? { nick: 'Bot', avatar: 2 }]
    this.state = createGame(this.map, this.rng, options.first)
    if (options.hand) this.state.hands[HUMAN] = [...options.hand]
  }

  subscribe(fn: (u: SessionUpdate) => void): () => void {
    this.listeners.add(fn)
    fn(this.update([]))
    this.schedule()
    return () => {
      this.listeners.delete(fn)
    }
  }

  act(a: Action): void {
    try {
      const { state, events } = applyAction(this.map, this.state, HUMAN, a, this.rng)
      this.commit(state, events)
    } catch (e) {
      if (!(e instanceof GameError)) throw e
      this.publish([], 'illegal')
    }
  }

  emote(_: Emote): void {
    // Nobody to show it to.
  }

  rematch(): void {
    this.cancel()
    this.state = createGame(this.map, this.rng, this.options.first)
    this.moves = 0
    this.delay = MOVE_DELAY
    this.tallies = emptyTallies()
    this.version++
    this.publish([])
    this.schedule()
  }

  leave(): void {
    this.cancel()
    this.listeners.clear()
  }

  private commit(state: GameState, events: GameEvent[]) {
    this.state = state
    this.version++
    this.tallies = countAttacks(this.tallies, events)
    this.delay = events.some((e) => e.t === 'attack') ? AFTER_ATTACK_DELAY : MOVE_DELAY
    if (state.phase === 'over') this.cancel()
    this.publish(events)
    this.schedule()
  }

  private schedule() {
    if (this.timer !== null || this.state.phase === 'over' || this.state.current !== BOT) return
    this.timer = setTimeout(() => {
      this.timer = null
      this.playBot()
    }, this.delay)
  }

  private cancel() {
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
  }

  private playBot() {
    let step: { state: GameState; events: GameEvent[] }
    try {
      if (++this.moves > MAX_MOVES_PER_TURN) step = finishTurn(this.map, this.state, this.rng)
      else step = applyAction(this.map, this.state, BOT, this.policy(this.map, viewFor(this.state, BOT), this.rng), this.rng)
    } catch (e) {
      if (!(e instanceof GameError)) throw e
      step = finishTurn(this.map, this.state, this.rng)
    }
    if (step.state.current !== BOT) this.moves = 0
    this.commit(step.state, step.events)
  }

  private update(events: GameEvent[], error?: string): SessionUpdate {
    const [you, bot] = this.players
    const room: RoomSnapshot = {
      code: 'LOCAL',
      mapId: this.map.id,
      status: this.state.phase === 'over' ? 'over' : 'playing',
      seat: HUMAN,
      players: [
        { ...you, online: true },
        { ...bot, online: true },
      ],
      rematch: [false, false],
      view: viewFor(this.state, HUMAN),
      version: this.version,
      deadline: null,
      now: Date.now(),
    }
    return {
      room,
      events: eventsFor(events, HUMAN),
      connection: 'ok',
      busy: false,
      clockOffset: 0,
      tallies: this.tallies,
      partial: false,
      ...(error ? { error } : {}),
    }
  }

  private publish(events: GameEvent[], error?: string) {
    const update = this.update(events, error)
    for (const fn of this.listeners) fn(update)
  }
}
