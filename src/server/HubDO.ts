/** A thin shell around HubCore: storage, the alarm and the calls to Telegram. */
import { DurableObject } from 'cloudflare:workers'
import type { Friend, Invited } from '../shared/protocol'
import { ALL_MAP_IDS, currentMapId, MAP_IDS } from '../maps'
import { callTelegram, type Reply } from './botApi'
import type { Env } from './env'
import { HubCore, type Call, type RoomReport } from './HubCore'
import { cryptoRng } from './random'
import { createRoom } from './RoomDO'

export class HubDO extends DurableObject<Env> {
  private readonly core: HubCore
  /** Invitations being made, so that a double tap does not make two. */
  private readonly making = new Map<string, Promise<Invited | null>>()

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    const { kv } = ctx.storage
    this.core = new HubCore(
      {
        get: (key) => kv.get(key),
        put: (key, value) => kv.put(key, value),
        delete: (key) => void kv.delete(key),
        list: <T>(prefix: string) => [...kv.list<T>({ prefix })],
      },
      cryptoRng,
    )
  }

  /** The player's friends. `canWrite` as in HubCore.seen. */
  async friends(id: number, canWrite?: boolean): Promise<Friend[]> {
    this.core.seen(id, canWrite)
    return this.core.friends(id)
  }

  async setCanWrite(id: number, canWrite: boolean): Promise<void> {
    this.core.seen(id, canWrite)
  }

  /** Invites a friend into the room `code`, or into a new one. Null if there is no such friend or room. */
  invite(from: number, ref: string, code: string | undefined, origin: string): Promise<Invited | null> {
    const key = `${from}:${ref}`
    const running = this.making.get(key)
    if (running) return running
    const made = this.makeInvite(from, ref, code, origin).finally(() => this.making.delete(key))
    this.making.set(key, made)
    return made
  }

  private async makeInvite(from: number, ref: string, given: string | undefined, origin: string): Promise<Invited | null> {
    this.core.setOrigin(origin)
    const friend = this.core.prepare(from, ref, Date.now())
    if (!friend) return null
    const { to, nick, pending } = friend
    if (pending && (given === undefined || given === pending)) return { code: pending, nick, sent: friend.sent! }

    let code = given
    let mapId = currentMapId(friend.mapId) ?? MAP_IDS[0]
    if (code === undefined) code = await createRoom(this.env, mapId, true)
    else {
      const room = this.env.ROOMS.get(this.env.ROOMS.idFromName(code))
      const info = await room.info()
      if (info?.status !== 'waiting' || !ALL_MAP_IDS.includes(info.mapId)) return null
      mapId = info.mapId
      await room.setDeclined(null)
    }
    const { calls, sent } = this.core.invite(from, to, code, mapId, Date.now())
    await this.rearm()
    let delivered = sent
    for (const call of calls) {
      const reply = await callTelegram(this.env, call)
      if (call.method !== 'sendMessage') continue
      const message = (reply.result as { message_id?: number } | undefined)?.message_id ?? null
      delivered = message !== null
      await this.send(this.core.delivered(code, message, refused(reply)))
    }
    return { code, nick, sent: delivered }
  }

  /** False if the invitation is no longer open. */
  async decline(id: number, code: string): Promise<boolean> {
    const declined = this.core.decline(id, code)
    if (!declined) return false
    await this.send(declined.calls)
    const seen = await this.env.ROOMS.get(this.env.ROOMS.idFromName(code)).setDeclined(declined.nick)
    if (!seen) await this.send(this.core.tell(declined.from, `${declined.nick}: зараз не можу грати`, code))
    return true
  }

  async block(id: number, ref: string, on: boolean, message: number): Promise<boolean> {
    const call = this.core.block(id, ref, on, message)
    if (call) await this.send([call])
    return call !== null
  }

  async report(report: RoomReport): Promise<void> {
    const calls = this.core.report(report, Date.now())
    await this.rearm()
    await this.send(calls)
  }

  async alarm(): Promise<void> {
    const calls = this.core.alarm(Date.now())
    await this.rearm()
    await this.send(calls)
  }

  private async rearm(): Promise<void> {
    const next = this.core.nextAlarm()
    if (next === null) await this.ctx.storage.deleteAlarm()
    else await this.ctx.storage.setAlarm(next)
  }

  private async send(calls: Call[]): Promise<void> {
    for (const call of calls) {
      const reply = await callTelegram(this.env, call)
      if (refused(reply)) this.core.seen(call.body.chat_id as number, false)
    }
  }
}

/** The player has blocked the bot or never started it. */
const refused = (reply: Reply) => reply.error_code === 403
