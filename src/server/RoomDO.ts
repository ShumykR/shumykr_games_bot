/** A thin shell around RoomCore: sockets, persistence and the alarm. */
import { DurableObject } from 'cloudflare:workers'
import type { MapId, PlayerId } from '../engine'
import type { RoomInfo, ServerMsg } from '../shared/protocol'
import { parseClientMsg } from '../shared/validate'
import { hubOf, type Env } from './env'
import { telegramUser } from './initData'
import { cryptoRng, roomCode } from './random'
import { RoomCore, type Out, type RoomData } from './RoomCore'
import { shownProfile } from './shown'
import { close, send, upgrade } from './socket'

interface Attachment {
  seat?: PlayerId // set after a successful hello
  dead?: boolean // replaced or refused; ignore from now on
}

type ErrorCode = Extract<ServerMsg, { t: 'error' }>['code']

const CLOSE_CODES = { replaced: 4000, full: 4001, not_found: 4004 } as const

const attachment = (ws: WebSocket): Attachment => (ws.deserializeAttachment() as Attachment | null) ?? {}

/** Creates a room under a fresh code. */
export async function createRoom(env: Env, mapId: MapId, friendly = false): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = roomCode(cryptoRng)
    if (await env.ROOMS.get(env.ROOMS.idFromName(code)).create(code, mapId, friendly)) return code
  }
  throw new Error('no free room code')
}

export class RoomDO extends DurableObject<Env> {
  private room: RoomCore | null = null
  private saved = ''
  private reported = ''

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.blockConcurrencyWhile(async () => {
      const data = await ctx.storage.get<RoomData>('room')
      if (!data) return
      this.saved = JSON.stringify(data)
      this.room = RoomCore.fromJSON(data)
      // Sockets survive hibernation but not a restart, so trust only the ones that exist.
      for (const seat of [0, 1] as const) this.room.setOnline(seat, this.socketsOf(seat).length > 0)
    })
  }

  /** False if the code is already taken. */
  async create(code: string, mapId: MapId, friendly = false): Promise<boolean> {
    if (this.room && !this.room.expired(Date.now())) return false
    this.room = RoomCore.create(code, mapId, Date.now(), friendly)
    await this.save()
    return true
  }

  async info(): Promise<RoomInfo | null> {
    return this.room && !this.room.expired(Date.now()) ? this.room.info() : null
  }

  /** Shows the inviter that the friend declined, or clears it. False if the inviter is not looking. */
  async setDeclined(nick: string | null): Promise<boolean> {
    if (!this.room || this.room.expired(Date.now())) return false
    await this.commit(this.room.setDeclined(nick, Date.now()))
    return this.ctx.getWebSockets().some((ws) => !attachment(ws).dead)
  }

  async fetch(): Promise<Response> {
    const { response, server } = upgrade(this.ctx)
    if (!this.room || this.room.expired(Date.now())) this.refuse(server, 'not_found')
    return response
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const msg = parseClientMsg(raw)
    const botToken = this.env.TELEGRAM_BOT_TOKEN
    const user = msg?.t === 'hello' && msg.tg && botToken ? await telegramUser(msg.tg, botToken, Date.now()) : null
    // Everything below runs without a pause, on the state as it is after the check above.
    const { seat, dead } = attachment(ws)
    if (dead) return
    const { room } = this
    const now = Date.now()
    if (!room || room.expired(now)) return this.refuse(ws, 'not_found')
    if (!msg) return send(ws, { t: 'error', code: 'bad_message' })

    let out: Out[]
    if (seat !== undefined) {
      out = room.handle(seat, msg, now, cryptoRng)
    } else {
      if (msg.t !== 'hello') return send(ws, { t: 'error', code: 'bad_message' })
      const joined = room.join(msg.token, shownProfile(msg.profile, user), now, cryptoRng, user?.id)
      if (joined.seat === null) return this.refuse(ws, joined.error)
      for (const old of this.socketsOf(joined.seat)) this.refuse(old, 'replaced')
      ws.serializeAttachment({ seat: joined.seat } satisfies Attachment)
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
    this.saved = ''
    await this.ctx.storage.deleteAlarm()
    await this.ctx.storage.deleteAll()
  }

  private async drop(ws: WebSocket): Promise<void> {
    const { seat, dead } = attachment(ws)
    ws.serializeAttachment({ seat, dead: true } satisfies Attachment)
    close(ws, 1000, 'bye') // completes the closing handshake
    if (!this.room || dead || seat === undefined || this.socketsOf(seat).length > 0) return
    await this.commit(this.room.disconnect(seat, Date.now()))
  }

  private socketsOf(seat: PlayerId): WebSocket[] {
    return this.ctx.getWebSockets().filter((ws) => {
      const a = attachment(ws)
      return a.seat === seat && !a.dead
    })
  }

  private refuse(ws: WebSocket, code: ErrorCode & keyof typeof CLOSE_CODES): void {
    send(ws, { t: 'error', code })
    ws.serializeAttachment({ ...attachment(ws), dead: true } satisfies Attachment)
    close(ws, CLOSE_CODES[code], code)
  }

  /** Persists and delivers. The output gate holds the messages until the write is durable. */
  private async commit(out: Out[], rearm = false): Promise<void> {
    const saved = this.save(rearm)
    for (const { to, msg } of out) for (const ws of this.socketsOf(to)) send(ws, msg)
    await saved
    this.tellHub()
  }

  /** The match does not wait for the hub, nor depend on it. */
  private tellHub(): void {
    const report = this.room?.report()
    if (!report) return
    // Coming and going is not news: it is read only when something else has changed.
    const news = JSON.stringify([report.status, report.winner, report.players.map((p) => p && [p.id, p.nick, p.avatar, p.photo])])
    if (news === this.reported) return
    this.reported = news
    this.ctx.waitUntil(
      hubOf(this.env)
        .report(report)
        .catch((error) => {
          this.reported = '' // The next change tells it again.
          console.error('hub report failed', error)
        }),
    )
  }

  /** `rearm` sets the alarm even if nothing changed, because a fired alarm is gone. */
  private async save(rearm = false): Promise<void> {
    const room = this.room!
    const json = JSON.stringify(room.toJSON())
    if (json === this.saved && !rearm) return
    this.saved = json
    await Promise.all([this.ctx.storage.put('room', room.toJSON()), this.ctx.storage.setAlarm(room.nextAlarm())])
  }
}
