/**
 * A player's connection to a room of the railway. The server leads the ride and tells of every tick; the phone shows it
 * a moment later, so that ticks which come unevenly are still seen evenly. One's own plans are marked at once.
 */
import type { TownId } from '../../rail/field'
import { withNews, type RideNews } from '../../rail/news'
import { draw, TICK, touch, type Ride, type RideEvent, type Tool } from '../../rail/ride'
import type { Profile } from '../../shared/protocol'
import { RAIL_VERSION, type RailClientMsg, type RailErrorCode, type RailServerMsg, type RailSnapshot } from '../../shared/railProtocol'
import { Link } from '../session/link'
import type { Platform } from '../session/platform'
import type { Game } from './session'

export interface OnlineState {
  room: RailSnapshot | null
  ride: OnlineRide | null
  connection: 'connecting' | 'ok' | 'lost'
  fatal: Exclude<RailErrorCode, 'bad_message'> | null
}

/** So far behind the server the picture is. */
const LAG_S = 0.15
/** A picture that is this late leaps. */
const LEAP_S = 1.2

type Waiting = { t: number; ack: number } & ({ news: RideNews } | { whole: Ride })
interface Own {
  k: 'touch' | 'draw'
  n: number
  x: number
  y: number
}

export class OnlineRide implements Game {
  ride: Ride
  private clock: number
  /** The last that has come, and when. */
  private latest: number
  private heardAt: number
  /** Come, but not shown yet. */
  private waiting: Waiting[] = []
  /** The doll of this player as the server has it; what is shown has the newest touches too. */
  private mine: string | undefined
  private own: Own[] = []
  private events: RideEvent[] = []

  constructor(
    whole: Ride,
    private room: RailSnapshot,
    private readonly send: (msg: RailClientMsg) => void,
    private readonly time: () => number,
  ) {
    this.ride = structuredClone(whole)
    this.ride.events = [] // old by now
    this.clock = this.latest = whole.t
    this.heardAt = time()
    this.keep()
  }

  get now(): number {
    return this.clock
  }
  get me(): number {
    return this.room.players[this.room.you]?.unit ?? -1
  }
  get names(): (string | null)[] {
    return this.ride.units.map((_, i) => this.room.players.find((p) => p.unit === i)?.nick ?? null)
  }
  get rests(): boolean {
    return !!this.room.rest
  }

  know(room: RailSnapshot): void {
    this.room = room
    if (room.ride) this.come({ t: room.ride.t, ack: room.ack, whole: room.ride })
  }
  take(news: RideNews, ack: number): void {
    this.come({ t: news.t, ack, news })
  }
  private come(what: Waiting): void {
    this.waiting.push(what)
    this.latest = what.t
    this.heardAt = this.time()
    // A page that nobody sees draws nothing: it must not gather a whole ride.
    if (this.waiting.length > 60) this.catchUp(Infinity)
  }

  advance(seconds: number): void {
    const goal = this.latest + Math.min(1, (this.time() - this.heardAt) / 1000) - LAG_S
    const apart = goal - this.clock
    if (Math.abs(apart) > LEAP_S) this.clock = goal
    else this.clock += Math.max(0, seconds + (apart - seconds) * 0.1)
    this.catchUp(this.clock)
    // Beyond what is known everybody stands: a guess would have to be taken back.
    this.clock = Math.min(this.clock, this.ride.t)
  }

  /** A tick is shown from its beginning to its end, as in a ride without a server. */
  private catchUp(to: number): void {
    let changed = false
    while (this.waiting.length && (this.waiting[0].t - TICK <= to || 'whole' in this.waiting[0])) {
      const next = this.waiting.shift()!
      this.restore()
      if ('whole' in next) {
        this.ride = structuredClone(next.whole)
        this.events.push(...next.whole.events)
      } else {
        withNews(this.ride, structuredClone(next.news))
        this.events.push(...(next.news.events ?? []))
      }
      this.ride.events = []
      this.own = this.own.filter((o) => o.n > next.ack)
      this.keep()
      changed = true
    }
    if (changed) for (const o of this.own) (o.k === 'touch' ? touch : draw)(this.ride, this.me, o.x, o.y)
  }
  private keep(): void {
    this.mine = JSON.stringify(this.ride.units[this.me])
  }
  private restore(): void {
    if (this.mine) this.ride.units[this.me] = JSON.parse(this.mine)
  }

  heard(): RideEvent[] {
    return this.events.splice(0)
  }

  private last = 0
  private tell(k: Own['k'], x: number, y: number): void {
    // It grows after a reload of the page too: the server remembers the last.
    const n = (this.last = Math.max(this.last + 1, this.time()))
    if (this.me >= 0) this.own.push({ k, n, x, y })
    this.send({ t: k, n, x, y })
  }
  touch(x: number, y: number): void {
    this.tell('touch', x, y)
    if (this.me >= 0) touch(this.ride, this.me, x, y)
  }
  draw(x: number, y: number): boolean {
    if (this.me < 0 || !draw(this.ride, this.me, x, y)) return false
    this.tell('draw', x, y)
    return true
  }
  choose(tool: Tool, road?: TownId): void {
    this.send({ t: 'vote', tool, ...(road ? { road } : {}) })
  }
}

export class OnlineRail {
  private state: OnlineState = { room: null, ride: null, connection: 'connecting', fatal: null }
  private readonly link: Link
  private readonly watchers = new Set<(s: OnlineState) => void>()

  constructor(
    url: string,
    hello: { token: string; profile: Profile; tg?: string },
    private readonly platform: Platform,
  ) {
    this.link = new Link(url, platform, {
      open: () => void this.link.send({ t: 'hello', ...hello, v: RAIL_VERSION }),
      message: (data) => this.receive(JSON.parse(data as string) as RailServerMsg),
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
  send = (msg: Exclude<RailClientMsg, { t: 'hello' }>): void => {
    this.link.send(msg)
  }

  private receive(msg: RailServerMsg): void {
    if (msg.t === 'error') {
      if (msg.code === 'bad_message') return
      this.link.stop()
      return this.change({ fatal: msg.code })
    }
    this.link.healthy()
    const { room: before, ride } = this.state
    if (msg.t === 'news') return ride?.take(msg.news, msg.ack)
    const { room } = msg
    // Another ride may have begun while this phone was away: time does not go back within one.
    const same = ride && room.ride && before?.phase !== 'lobby' && room.ride.t >= ride.ride.t - 1
    if (same) ride.know(room)
    this.change({ room, connection: 'ok', ride: same ? ride : room.ride && new OnlineRide(room.ride, room, this.send as (msg: RailClientMsg) => void, () => this.platform.now()) })
  }

  private change(over: Partial<OnlineState>): void {
    this.state = { ...this.state, ...over }
    for (const fn of this.watchers) fn(this.state)
  }
}
