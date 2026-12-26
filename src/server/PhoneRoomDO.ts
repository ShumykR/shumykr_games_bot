/** A thin shell around PhoneRoomCore: sockets, persistence and the alarm. */
import { DurableObject } from 'cloudflare:workers'
import type { Drawing } from '../phone/draw'
import type { PhoneErrorCode, PhoneServerMsg } from '../shared/phoneProtocol'
import { parsePhoneMsg } from '../shared/phoneValidate'
import { hubOf, type Env } from './env'
import { telegramId } from './initData'
import { attach, detach, PhoneRoomCore, type PhoneOut, type PhoneRoomData } from './PhoneRoomCore'
import { cryptoRng, roomCode } from './random'
import { close, send, upgrade } from './socket'

interface Attachment {
  token?: string // set after a successful hello; the seat is looked up by it
  dead?: boolean // replaced or refused; ignore from now on
}

const CLOSE_CODES = { replaced: 4000, full: 4001, started: 4002, not_found: 4004 } as const

const attachment = (ws: WebSocket): Attachment => (ws.deserializeAttachment() as Attachment | null) ?? {}

/** Creates a room under a fresh code. */
export async function createPhoneRoom(env: Env): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = roomCode(cryptoRng)
    if (await env.PHONE_ROOMS.get(env.PHONE_ROOMS.idFromName(code)).create(code)) return code
  }
  throw new Error('no free room code')
}

export class PhoneRoomDO extends DurableObject<Env> {
  private room: PhoneRoomCore | null = null
  /** What storage holds, by key, so that only what changed is written. */
  private saved = new Map<string, string>()
  private reported = ''

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.blockConcurrencyWhile(async () => {
      const data = await ctx.storage.get<PhoneRoomData>('room')
      if (!data) return
      const drawings = await ctx.storage.list<Drawing>({ prefix: 'd:' })
      this.saved.set('room', JSON.stringify(data))
      for (const [key, drawing] of drawings) this.saved.set(key, JSON.stringify(drawing))
      this.room = PhoneRoomCore.fromJSON(attach(data, drawings))
      // Sockets survive hibernation but not a restart, so trust only the ones that exist.
      this.room.toJSON().seats.forEach((s, seat) => this.room!.setOnline(seat, this.socketsOf(s.token).length > 0))
    })
  }

  /** False if the code is already taken. */
  async create(code: string): Promise<boolean> {
    if (this.room && !this.room.expired(Date.now())) return false
    this.room = PhoneRoomCore.create(code, Date.now())
    await this.save()
    return true
  }

  async info(): Promise<{ status: 'waiting' | 'playing' | 'over'; full: boolean } | null> {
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
    const msg = parsePhoneMsg(raw)
    const botToken = this.env.TELEGRAM_BOT_TOKEN
    const tgId = msg?.t === 'hello' && msg.tg && botToken ? await telegramId(msg.tg, botToken, Date.now()) : null
    // Everything below runs without a pause, on the state as it is after the check above.
    const { token, dead } = attachment(ws)
    if (dead) return
    const { room } = this
    const now = Date.now()
    if (!room || room.expired(now)) return this.refuse(ws, 'not_found')
    if (!msg) return send(ws, { t: 'error', code: 'bad_message' })

    let out: PhoneOut[]
    const seat = token === undefined ? null : room.seatOf(token)
    if (seat !== null) {
      out = room.handle(seat, msg, now, cryptoRng)
    } else {
      if (msg.t !== 'hello') return send(ws, { t: 'error', code: 'bad_message' })
      const joined = room.join(msg.token, msg.profile, now, tgId)
      if (joined.seat === null) return this.refuse(ws, joined.error)
      // The same seat in another tab, or on another device of the same account.
      for (const other of this.ctx.getWebSockets()) {
        const theirs = attachment(other).token
        if (other !== ws && theirs !== undefined && !attachment(other).dead && (theirs === msg.token || room.seatOf(theirs) === null)) this.refuse(other, 'replaced')
      }
      ws.serializeAttachment({ token: msg.token } satisfies Attachment)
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

  private refuse(ws: WebSocket, code: PhoneErrorCode & keyof typeof CLOSE_CODES): void {
    send(ws, { t: 'error', code } satisfies PhoneServerMsg)
    ws.serializeAttachment({ ...attachment(ws), dead: true } satisfies Attachment)
    close(ws, CLOSE_CODES[code], code)
  }

  /** Persists and delivers. The output gate holds the messages until the write is durable. */
  private async commit(out: PhoneOut[], rearm = false): Promise<void> {
    const saved = this.save(rearm)
    const seats = this.room!.toJSON().seats
    for (const { to, msg } of out) for (const ws of this.socketsOf(seats[to].token)) send(ws, msg)
    await saved
    this.tellHub()
  }

  /** The match does not wait for the hub, nor depend on it. */
  private tellHub(): void {
    const report = this.room!.report()
    if (!report.players.length) return
    const news = JSON.stringify(report)
    if (news === this.reported) return
    this.reported = news
    this.ctx.waitUntil(
      hubOf(this.env)
        .phoneReport(report)
        .catch((error) => {
          this.reported = '' // The next change tells it again.
          console.error('hub report failed', error)
        }),
    )
  }

  /** `rearm` sets the alarm even if nothing changed, because a fired alarm is gone. */
  private async save(rearm = false): Promise<void> {
    const room = this.room!
    const { data, drawings } = detach(room.toJSON())
    const next = new Map<string, unknown>([['room', data], ...drawings])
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
