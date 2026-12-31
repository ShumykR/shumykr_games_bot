/** A player's connection to a room of the crowd. The server leads the fair and sends ways to walk; the phone moves people along them. */
import { REACH, withNews, type FairEvent, type FairView, type Result } from '../../crowd/fair'
import { apart, whereIs, type PlaceId, type Point } from '../../crowd/field'
import type { CrowdClientMsg, CrowdErrorCode, CrowdServerMsg, CrowdSnapshot } from '../../shared/crowdProtocol'
import type { Profile } from '../../shared/protocol'
import { Link } from '../session/link'
import type { Platform } from '../session/platform'
import type { Game } from './session'

export interface OnlineState {
  room: CrowdSnapshot | null
  round: OnlineRound | null
  connection: 'connecting' | 'ok' | 'lost'
  fatal: Exclude<CrowdErrorCode, 'bad_message'> | null
}

/** Without news for so long people stop, rather than walk on by a guess. */
const MOST_AHEAD_S = 1
const LEAP_S = 1.5

export class OnlineRound implements Game {
  private clock: number
  private told: number
  private heardAt: number

  constructor(
    public view: FairView,
    private room: CrowdSnapshot,
    private readonly send: (msg: CrowdClientMsg) => void,
    private readonly time: () => number,
  ) {
    this.clock = view.t
    this.told = view.events.length // what was before is old
    this.heardAt = time()
  }

  get me(): number {
    return this.room.me!
  }
  get now(): number {
    return this.clock
  }

  /** From the server. */
  take(view: FairView): void {
    this.view = view
    this.heardAt = this.time()
  }
  know(room: CrowdSnapshot): void {
    this.room = room
    if (room.fair) this.take(room.fair)
  }

  nameOf(seat: number): string {
    return this.room.names?.[seat]?.nick ?? ''
  }

  advance(seconds: number): void {
    const { view } = this
    const since = Math.min(MOST_AHEAD_S, (this.time() - this.heardAt) / 1000)
    const goal = view.over ? view.t : view.t + since
    const apart = goal - this.clock
    // News comes unevenly, people walk evenly.
    if (Math.abs(apart) > LEAP_S) this.clock = goal
    else this.clock = Math.max(this.clock, Math.min(goal + 0.3, this.clock + seconds + (apart - seconds) * 0.08))
    if (view.over) this.clock = view.t
  }

  heard(): FairEvent[] {
    const news = this.view.events.slice(this.told)
    this.told = this.view.events.length
    return news
  }

  go(to: Point, run: boolean): void {
    this.send({ t: 'go', to, run })
  }

  expose(guest: number): boolean {
    const { guests, me, t } = this.view
    const at = (i: number) => whereIs(guests[i].leg, this.clock).p
    if (me.end || t < me.rest || guests[guest].gone !== undefined || apart(at(guest), at(me.guest)) > REACH) return false
    this.send({ t: 'expose', guest })
    return true
  }

  ring(place: PlaceId): void {
    this.send({ t: 'ring', place })
  }

  results(): Result[] | null {
    return this.room.results ?? null
  }

  likes(): [number, number | string][] {
    return (this.room.likes ?? []).map(([guest, player]) => {
      const seat = this.room.names?.findIndex((n) => n.player === player) ?? -1
      return [guest, seat >= 0 ? seat : (this.room.players[player]?.nick ?? '')]
    })
  }
}

export class OnlineCrowd {
  private state: OnlineState = { room: null, round: null, connection: 'connecting', fatal: null }
  private readonly link: Link
  private readonly watchers = new Set<(s: OnlineState) => void>()

  constructor(
    url: string,
    hello: { token: string; profile: Profile; tg?: string },
    private readonly platform: Platform,
  ) {
    this.link = new Link(url, platform, {
      open: () => void this.link.send({ t: 'hello', ...hello }),
      message: (data) => this.receive(JSON.parse(data as string) as CrowdServerMsg),
      lost: () => this.change({ connection: 'lost' }),
    })
  }

  watch(fn: (s: OnlineState) => void): void {
    this.watchers.add(fn)
    fn(this.state)
  }

  start(): void {
    this.change({ fatal: null })
    this.link.start()
  }

  stop(): void {
    this.link.stop()
  }

  send = (msg: Exclude<CrowdClientMsg, { t: 'hello' }>): void => {
    this.link.send(msg)
  }

  private receive(msg: CrowdServerMsg): void {
    if (msg.t === 'error') {
      if (msg.code === 'bad_message') return
      this.link.stop()
      return this.change({ fatal: msg.code })
    }
    this.link.healthy()
    const { room, round } = this.state
    if (msg.t === 'news') return round?.take(withNews(round.view, msg.news))
    if (msg.t === 'fair') {
      if (!room) return
      if (round) return round.take(msg.view)
      return this.change({ round: this.open(msg.view, room) })
    }
    const next = msg.room
    // The server begins a round anew; a round that is over stays on the screen until then.
    const same = round && next.phase !== 'lobby' && next.round === room?.round && next.me !== undefined && !(next.phase === 'round' && room.phase !== 'round')
    if (same) round.know(next)
    this.change({ room: next, connection: 'ok', round: same ? round : next.fair ? this.open(next.fair, next) : null })
  }

  private open = (view: FairView, room: CrowdSnapshot) => new OnlineRound(view, room, this.send as (msg: CrowdClientMsg) => void, () => this.platform.now())

  private change(over: Partial<OnlineState>): void {
    this.state = { ...this.state, ...over }
    for (const fn of this.watchers) fn(this.state)
  }
}
