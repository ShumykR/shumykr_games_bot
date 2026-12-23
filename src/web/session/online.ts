/** A match in a room on the server. The server is the truth; this only shows its last snapshot. */
import type { Action, GameEvent } from '../../engine/types'
import type { ClientMsg, Emote, Profile, RoomSnapshot, ServerMsg } from '../../shared/protocol'
import { Link } from './link'
import type { Platform } from './platform'
import { nextTally, type TallyState } from './tally'
import type { MatchSession, SessionUpdate } from './types'

export type Fatal = 'full' | 'not_found' | 'replaced'

export interface OnlineState {
  room: RoomSnapshot | null
  connection: 'ok' | 'reconnecting'
  /** Set once the server has turned us away; nothing is retried after that. */
  fatal: Fatal | null
}

/** A quick reconnect, after waking the phone, is not worth a banner. */
const BANNER_AFTER_MS = 800
/** An action unanswered for this long means a socket that only looks open: without a new one the turn is lost. */
const ANSWER_WITHIN_MS = 4000
const FATAL_CODES: Record<number, Fatal> = { 4000: 'replaced', 4001: 'full', 4004: 'not_found' }
const TALLY_KEY = 'tally'

export class OnlineSession implements MatchSession {
  state: OnlineState = { room: null, connection: 'ok', fatal: null }
  private readonly link: Link
  private readonly listeners = new Set<(u: SessionUpdate) => void>()
  private readonly watchers = new Set<(s: OnlineState) => void>()
  private tally: TallyState | null = null
  private clockOffset = 0
  /** The server has answered on the current socket. */
  private welcomed = false
  private pending: { action: Action; version: number } | null = null
  private banner: ReturnType<typeof setTimeout> | null = null
  private emotes = 0

  constructor(
    url: string,
    hello: { token: string; profile: Profile; tg?: string },
    private readonly platform: Platform,
  ) {
    this.link = new Link(url, platform, {
      open: () => {
        // A fresh socket may follow one that was dropped without a word: its unanswered action is gone.
        this.welcomed = false
        this.pending = null
        this.link.send({ t: 'hello', ...hello } satisfies ClientMsg)
      },
      message: (data) => this.receive(data),
      lost: (code) => this.lost(code),
    })
  }

  /** Connects, or takes the seat back after being replaced. */
  start(): void {
    this.welcomed = false
    this.pending = null
    this.set({ fatal: null })
    this.link.start()
    this.expectWelcome()
  }

  watch(fn: (s: OnlineState) => void): () => void {
    this.watchers.add(fn)
    fn(this.state)
    return () => void this.watchers.delete(fn)
  }

  subscribe(fn: (u: SessionUpdate) => void): () => void {
    this.listeners.add(fn)
    if (this.state.room) fn(this.update([]))
    return () => void this.listeners.delete(fn)
  }

  act(action: Action): void {
    const { room, fatal } = this.state
    if (this.pending || fatal || !this.welcomed || !room) return
    if (!this.link.send({ t: 'action', version: room.version, action } satisfies ClientMsg)) return
    const sent = (this.pending = { action, version: room.version })
    setTimeout(() => {
      if (this.pending !== sent) return
      this.welcomed = false
      this.link.reopen()
      this.expectWelcome()
    }, ANSWER_WITHIN_MS)
    this.publish([])
  }

  emote(emote: Emote): void {
    if (this.welcomed) this.link.send({ t: 'emote', emote } satisfies ClientMsg)
  }

  rematch(): void {
    if (this.welcomed) this.link.send({ t: 'rematch' } satisfies ClientMsg)
  }

  /** Frees the seat, so that nobody starts a game against someone who has gone. */
  giveUpSeat(): void {
    this.link.send({ t: 'leave' } satisfies ClientMsg)
  }

  leave(): void {
    this.pending = null
    this.clearBanner()
    this.link.stop()
    this.listeners.clear()
    this.watchers.clear()
  }

  private receive(data: unknown): void {
    const msg = JSON.parse(String(data)) as ServerMsg
    if (msg.t === 'room') return this.enter(msg.room, msg.events)
    if (msg.t === 'emote') return this.publish([], { emote: { from: msg.from, emote: msg.emote, id: ++this.emotes } })
    if (msg.code === 'full' || msg.code === 'not_found' || msg.code === 'replaced') return this.refused(msg.code)
    const pending = this.pending
    this.pending = null
    const room = this.state.room
    // A resignation must not be lost to the opponent moving at the same moment.
    if (msg.code === 'stale' && pending?.action.t === 'resign' && room && room.version > pending.version) return this.act(pending.action)
    this.publish([], msg.code === 'illegal' ? { error: 'illegal' } : {})
  }

  private enter(room: RoomSnapshot, events: GameEvent[]): void {
    this.welcomed = true
    this.clearBanner()
    this.link.healthy()
    this.clockOffset = room.now - this.platform.now()
    // A newer version answers the pending action, or overtakes it; a resignation waits for its error.
    if (this.pending && room.version > this.pending.version && this.pending.action.t !== 'resign') this.pending = null
    if (room.status === 'over') this.pending = null
    this.count(room, events)
    this.set({ room, connection: 'ok' })
    this.publish(events)
  }

  private lost(code: number): void {
    const fatal = FATAL_CODES[code]
    if (fatal) return this.refused(fatal)
    this.welcomed = false
    this.pending = null
    this.clearBanner()
    this.set({ connection: 'reconnecting' })
    this.publish([])
  }

  private refused(fatal: Fatal): void {
    this.welcomed = false
    this.pending = null
    this.clearBanner()
    this.link.stop()
    this.set({ fatal })
  }

  /** Shows the banner if a fresh connection stays silent for a while. */
  private expectWelcome(): void {
    this.clearBanner()
    this.banner = setTimeout(() => {
      if (this.welcomed) return
      this.set({ connection: 'reconnecting' })
      this.publish([])
    }, BANNER_AFTER_MS)
  }

  private clearBanner(): void {
    if (this.banner) clearTimeout(this.banner)
    this.banner = null
  }

  /** Counted here and saved, so that a reload keeps the statistics. */
  private count(room: RoomSnapshot, events: GameEvent[]): void {
    if (!this.tally) {
      try {
        const saved = JSON.parse(this.platform.read(TALLY_KEY) ?? 'null') as (TallyState & { code: string }) | null
        if (saved?.code === room.code && saved.version <= room.version) this.tally = saved
      } catch {
        // A damaged record only costs the statistics.
      }
    }
    this.tally = nextTally(this.tally, room, events)
    this.platform.write(TALLY_KEY, JSON.stringify({ code: room.code, ...this.tally }))
  }

  private set(patch: Partial<OnlineState>): void {
    this.state = { ...this.state, ...patch }
    for (const fn of this.watchers) fn(this.state)
  }

  private update(events: GameEvent[], extra: Partial<SessionUpdate> = {}): SessionUpdate {
    return {
      room: this.state.room!,
      events,
      connection: this.state.connection,
      busy: this.pending !== null,
      clockOffset: this.clockOffset,
      tallies: this.tally!.tallies,
      partial: this.tally!.partial,
      ...extra,
    }
  }

  private publish(events: GameEvent[], extra: Partial<SessionUpdate> = {}): void {
    if (!this.state.room) return
    const update = this.update(events, extra)
    for (const fn of this.listeners) fn(update)
  }
}
