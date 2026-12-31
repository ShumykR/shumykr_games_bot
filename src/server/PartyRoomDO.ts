/** A thin shell around the room of a game for a company: sockets, persistence and the alarm. */
import { DurableObject } from 'cloudflare:workers'
import type { Rng } from '../engine/types'
import type { BearServerMsg } from '../shared/bearProtocol'
import type { CrowdServerMsg } from '../shared/crowdProtocol'
import type { KitchenServerMsg } from '../shared/kitchenProtocol'
import type { PhoneServerMsg } from '../shared/phoneProtocol'
import type { Profile } from '../shared/protocol'
import type { RailServerMsg } from '../shared/railProtocol'
import type { SubServerMsg } from '../shared/subProtocol'
import type { Env } from './env'
import { telegramUser } from './initData'
import type { Joined, Out, PartyData, PartyReport } from './party'
import { cryptoRng, roomCode } from './random'
import { shownProfile } from './shown'
import { close, send, upgrade } from './socket'

interface Attachment {
  token?: string // set after a successful hello; the seat is looked up by it
  dead?: boolean // replaced or refused; ignore from now on
}

interface Hello {
  t: 'hello'
  v?: number // of the app, where a game asks for it
  token: string
  profile: Profile
  tg?: string
}

interface Core<ClientMsg> {
  toJSON(): PartyData
  expired(now: number): boolean
  nextAlarm(): number
  seatOf(token: string): number | null
  report(): PartyReport
  join(token: string, profile: Profile, now: number, tgId?: number | null, version?: number): Joined<unknown>
  disconnect(seat: number, now: number): Out<unknown>[]
  setOnline(seat: number, online: boolean): void
  setDeclined(nick: string, now: number): Out<unknown>[]
  clearDeclined(nick: string, now: number): Out<unknown>[]
  handle(seat: number, msg: ClientMsg, now: number, rng: Rng): Out<unknown>[]
  alarm(now: number, rng: Rng): { out: Out<unknown>[]; expired: boolean }
}

const CLOSE_CODES = { replaced: 4000, full: 4001, started: 4002, not_found: 4004 } as const

const attachment = (ws: WebSocket): Attachment => (ws.deserializeAttachment() as Attachment | null) ?? {}

/** Creates a room under a fresh code. */
export async function createPartyRoom(rooms: { idFromName(name: string): DurableObjectId; get(id: DurableObjectId): { create(code: string): Promise<boolean> } }): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = roomCode(cryptoRng)
    if (await rooms.get(rooms.idFromName(code)).create(code)) return code
  }
  throw new Error('no free room code')
}

export abstract class PartyRoomDO<ClientMsg extends { t: string }, Room extends Core<ClientMsg>> extends DurableObject<Env> {
  protected room: Room | null = null
  /** What storage holds, by key, so that only what changed is written. */
  private saved = new Map<string, string>()
  private reported = ''

  protected abstract parse(raw: unknown): ClientMsg | null
  protected abstract fresh(code: string, now: number): Room
  /** The room as it was stored, or null if there is none. */
  protected abstract unpack(stored: Map<string, unknown>): Room | null
  protected abstract pack(room: Room): Map<string, unknown>
  protected abstract tell(report: PartyReport): Promise<unknown>
  /** Takes a message that changes nothing worth storing or telling at once. */
  protected quick(_room: Room, _seat: number, _msg: ClientMsg, _now: number): boolean {
    return false
  }
  /** Called when the room has been loaded or changed. */
  protected settled(_room: Room | null): void {}

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.blockConcurrencyWhile(async () => {
      const stored = await ctx.storage.list()
      for (const [key, value] of stored) this.saved.set(key, JSON.stringify(value))
      this.room = this.unpack(stored)
      // Sockets survive hibernation but not a restart, so trust only the ones that exist.
      this.room?.toJSON().seats.forEach((s, seat) => this.room!.setOnline(seat, this.socketsOf(s.token).length > 0))
      this.settled(this.room)
    })
  }

  /** False if the code is already taken. */
  async create(code: string): Promise<boolean> {
    if (this.room && !this.room.expired(Date.now())) return false
    this.room = this.fresh(code, Date.now())
    await this.save()
    return true
  }

  async info(): Promise<{ status: PartyReport['status']; full: boolean } | null> {
    if (!this.room || this.room.expired(Date.now())) return null
    const { status, full } = this.room.report()
    return { status, full }
  }

  /** Shows the room that an invited friend declined. */
  async setDeclined(nick: string): Promise<void> {
    if (this.room && !this.room.expired(Date.now())) await this.commit(this.room.setDeclined(nick, Date.now()))
  }

  /** The friend who declined is called again. */
  async clearDeclined(nick: string): Promise<void> {
    if (this.room && !this.room.expired(Date.now())) await this.commit(this.room.clearDeclined(nick, Date.now()))
  }

  async fetch(): Promise<Response> {
    const { response, server } = upgrade(this.ctx)
    if (!this.room || this.room.expired(Date.now())) this.refuse(server, 'not_found')
    return response
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const msg = this.parse(raw)
    const hello = msg?.t === 'hello' ? (msg as unknown as Hello) : null
    const botToken = this.env.TELEGRAM_BOT_TOKEN
    const user = hello?.tg && botToken ? await telegramUser(hello.tg, botToken, Date.now()) : null
    // Everything below runs without a pause, on the state as it is after the check above.
    const { token, dead } = attachment(ws)
    if (dead) return
    const { room } = this
    const now = Date.now()
    if (!room || room.expired(now)) return this.refuse(ws, 'not_found')
    if (!msg) return send(ws, { t: 'error', code: 'bad_message' })

    let out: Out<unknown>[]
    const seat = token === undefined ? null : room.seatOf(token)
    if (seat !== null) {
      if (this.quick(room, seat, msg, now)) return
      out = room.handle(seat, msg, now, cryptoRng)
    } else {
      if (!hello) return send(ws, { t: 'error', code: 'bad_message' })
      const joined = room.join(hello.token, shownProfile(hello.profile, user), now, user?.id, hello.v)
      if (joined.seat === null) return this.refuse(ws, joined.error)
      // The same seat in another tab, or on another device of the same account.
      for (const other of this.ctx.getWebSockets()) {
        const theirs = attachment(other).token
        if (other !== ws && theirs !== undefined && !attachment(other).dead && (theirs === hello.token || room.seatOf(theirs) === null)) this.refuse(other, 'replaced')
      }
      ws.serializeAttachment({ token: hello.token } satisfies Attachment)
      out = joined.out
    }
    await this.commit(out)
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    await this.drop(ws)
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.drop(ws)
  }

  async alarm(): Promise<void> {
    if (!this.room) return
    const { out, expired } = this.room.alarm(Date.now(), cryptoRng)
    if (!expired) return this.commit(out, true)
    for (const ws of this.ctx.getWebSockets()) this.refuse(ws, 'not_found')
    this.room = null
    this.settled(null)
    this.saved.clear()
    await this.ctx.storage.deleteAlarm()
    await this.ctx.storage.deleteAll()
  }

  private async drop(ws: WebSocket): Promise<void> {
    const { token, dead } = attachment(ws)
    ws.serializeAttachment({ token, dead: true } satisfies Attachment)
    close(ws, 1000, 'bye') // completes the closing handshake
    if (!this.room || dead || token === undefined || this.socketsOf(token).length > 0) return
    const seat = this.room.seatOf(token)
    if (seat !== null) await this.commit(this.room.disconnect(seat, Date.now()))
  }

  private socketsOf(token: string): WebSocket[] {
    return this.ctx.getWebSockets().filter((ws) => {
      const a = attachment(ws)
      return a.token === token && !a.dead
    })
  }

  private refuse(ws: WebSocket, code: keyof typeof CLOSE_CODES): void {
    send(ws, { t: 'error', code })
    ws.serializeAttachment({ ...attachment(ws), dead: true } satisfies Attachment)
    close(ws, CLOSE_CODES[code], code)
  }

  /** Persists and delivers. The output gate holds the messages until the write is durable. */
  protected async commit(out: Out<unknown>[], rearm = false): Promise<void> {
    const saved = this.save(rearm)
    this.deliver(out)
    this.settled(this.room)
    await saved
    this.tellHub()
  }

  protected deliver(out: Out<unknown>[]): void {
    const seats = this.room!.toJSON().seats
    for (const { to, msg } of out) for (const ws of this.socketsOf(seats[to].token)) send(ws, msg as PhoneServerMsg | SubServerMsg | BearServerMsg | CrowdServerMsg | RailServerMsg | KitchenServerMsg)
  }

  /** The match does not wait for the hub, nor depend on it. */
  private tellHub(): void {
    const report = this.room!.report()
    if (!report.players.length) return
    const news = JSON.stringify(report)
    if (news === this.reported) return
    this.reported = news
    this.ctx.waitUntil(
      this.tell(report).catch((error) => {
        this.reported = '' // The next change tells it again.
        console.error('hub report failed', error)
      }),
    )
  }

  /** `rearm` sets the alarm even if nothing changed, because a fired alarm is gone. */
  private async save(rearm = false): Promise<void> {
    const room = this.room!
    const next = this.pack(room)
    const writes: Promise<unknown>[] = []
    for (const [key, value] of next) {
      const json = JSON.stringify(value)
      if (json === this.saved.get(key)) continue
      this.saved.set(key, json)
      writes.push(this.ctx.storage.put(key, value))
    }
    const gone = [...this.saved.keys()].filter((key) => !next.has(key))
    for (const key of gone) {
      this.saved.delete(key)
      writes.push(this.ctx.storage.delete(key))
    }
    if (writes.length || rearm) writes.push(this.ctx.storage.setAlarm(room.nextAlarm()))
    await Promise.all(writes)
  }
}
