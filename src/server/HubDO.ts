/** A thin shell around HubCore, ArenaCore and PartyInvites: storage, the alarm, the calls to Telegram and to Head Bash. */
import { DurableObject } from 'cloudflare:workers'
import type { Friend, Invited } from '../shared/protocol'
import { ALL_MAP_IDS, currentMapId, MAP_IDS } from '../maps'
import { ArenaCore } from './ArenaCore'
import { arenaApi, EVENTS_PAGE } from './arenaApi'
import { callTelegram, type Reply } from './botApi'
import { partyRooms, type Env } from './env'
import { forgetOnce } from './forget'
import { HubCore, type Call, type RoomReport } from './HubCore'
import { People, type Store } from './People'
import type { PartyReport } from './party'
import { PARTY_GAMES, PartyInvites, type PartyId } from './PartyInvites'
import { cryptoRng } from './random'
import { createRoom } from './RoomDO'

/** How often the events of Head Bash are read while a lobby is open, and after a failure. */
const POLL_MS = 4000
const POLL_RETRY_MS = 30_000

/** `again`: the same invitation was made a moment ago. */
export type ArenaInvited = 'ok' | 'again' | 'unavailable' | 'unknown'

export class HubDO extends DurableObject<Env> {
  private readonly people: People
  private readonly core: HubCore
  private readonly arena: ArenaCore
  private readonly parties: Record<PartyId, PartyInvites>
  /** Invitations being made, so that a double tap does not make two. */
  private readonly making = new Map<string, Promise<Invited | null>>()
  private readonly makingArena = new Map<string, Promise<ArenaInvited>>()
  private pollAt = 0

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    const { kv } = ctx.storage
    const store: Store = {
      get: (key) => kv.get(key),
      put: (key, value) => kv.put(key, value),
      delete: (key) => void kv.delete(key),
      list: <T>(prefix: string) => [...kv.list<T>({ prefix })],
    }
    forgetOnce(store)
    this.people = new People(store, cryptoRng)
    this.core = new HubCore(store, this.people)
    this.arena = new ArenaCore(store, this.people)
    this.parties = { phone: new PartyInvites(store, this.people, PARTY_GAMES.phone), sub: new PartyInvites(store, this.people, PARTY_GAMES.sub), bear: new PartyInvites(store, this.people, PARTY_GAMES.bear), crowd: new PartyInvites(store, this.people, PARTY_GAMES.crowd), rail: new PartyInvites(store, this.people, PARTY_GAMES.rail), kitchen: new PartyInvites(store, this.people, PARTY_GAMES.kitchen) }
  }

  /** Answers only if objects can run now. */
  async awake(): Promise<void> {}

  /** The player's friends. `canWrite` as in People.seen. */
  async friends(id: number, canWrite?: boolean): Promise<Friend[]> {
    this.people.seen(id, canWrite)
    return this.people.friends(id)
  }

  async setCanWrite(id: number, canWrite: boolean): Promise<void> {
    this.people.seen(id, canWrite)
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
    let mapId = currentMapId(friend.mapId ?? null) ?? MAP_IDS[Math.floor(cryptoRng() * MAP_IDS.length)]
    if (code === undefined) code = await createRoom(this.env, mapId, true)
    else {
      const room = this.env.ROOMS.get(this.env.ROOMS.idFromName(code))
      const info = await room.info()
      if (info?.status !== 'waiting' || !ALL_MAP_IDS.includes(info.mapId)) return null
      mapId = info.mapId
      await room.setDeclined(null)
    }
    // One invitation per friend, whatever the game.
    const earlier = this.arena.withdraw(from, to)
    earlier.calls.push(...this.withdrawParties(from, to))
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
    await this.drop(earlier)
    return { code, nick, sent: delivered }
  }

  /** Calls a friend to Head Bash, or with `ref` null makes a link for a new one. The answer comes as messages of the bot. */
  arenaInvite(from: number, ref: string | null, bot: string): Promise<ArenaInvited> {
    const key = `${from}:${ref ?? ''}`
    const running = this.makingArena.get(key)
    if (running) return running.then((made) => (made === 'ok' ? 'again' : made))
    const made = this.makeArenaInvite(from, ref, bot).finally(() => this.makingArena.delete(key))
    this.makingArena.set(key, made)
    return made
  }

  private async makeArenaInvite(from: number, ref: string | null, bot: string): Promise<ArenaInvited> {
    this.people.seen(from, true) // They are talking to the bot.
    const friend = ref === null ? null : this.people.friendBy(from, ref)
    if (friend === undefined) return 'unknown'
    const to = friend?.id ?? null
    if (this.arena.pending(from, to, Date.now())) return 'again'
    const code = await arenaApi(this.env).createLobby(crypto.randomUUID())
    if (!code) return 'unavailable'

    const earlier = this.arena.withdraw(from, to)
    if (to !== null) earlier.calls.push(...this.core.withdraw(from, to), ...this.withdrawParties(from, to))
    const { calls } = this.arena.invite(from, to, code, bot, Date.now())
    this.pollAt = Date.now() + POLL_MS
    await this.rearm()
    for (const { note, call } of calls) {
      const reply = await callTelegram(this.env, call)
      const message = (reply.result as { message_id?: number } | undefined)?.message_id ?? null
      await this.send(this.arena.delivered(code, note, message, refused(reply)))
    }
    await this.drop(earlier)
    return 'ok'
  }

  /** False if the invitation is no longer open. */
  async arenaDecline(id: number, code: string): Promise<boolean> {
    const calls = this.arena.decline(id, code)
    if (calls) await this.send(calls)
    return calls !== null
  }

  async arenaCancel(id: number, code: string): Promise<boolean> {
    const calls = this.arena.cancel(id, code)
    if (calls) await this.drop({ calls, cancel: [code] })
    return calls !== null
  }

  /** Tells about withdrawn invitations to Head Bash and closes their lobbies. */
  private async drop({ calls, cancel }: { calls: Call[]; cancel: string[] }): Promise<void> {
    await this.send(calls)
    for (const code of cancel) await arenaApi(this.env).cancelLobby(code)
  }

  /** Reads what has happened in the open lobbies. */
  private async poll(): Promise<void> {
    this.pollAt = Date.now() + POLL_MS
    for (;;) {
      const page = await arenaApi(this.env).events(this.arena.cursor())
      if (!page) {
        this.pollAt = Date.now() + POLL_RETRY_MS
        return
      }
      const before = this.arena.cursor()
      await this.send(this.arena.events(page.events, page.cursor, Date.now()))
      if (page.events.length < EVENTS_PAGE || this.arena.cursor() === before) return
    }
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

  private everyParty = <T>(of: (party: PartyInvites, id: PartyId) => T[]): T[] => (Object.keys(this.parties) as PartyId[]).flatMap((id) => of(this.parties[id], id))
  private withdrawParties = (from: number, to: number, except?: PartyId): Call[] => this.everyParty((party, id) => (id === except ? [] : party.withdraw(from, to)))

  private partyRoom(game: PartyId, code: string) {
    const rooms = partyRooms(this.env, game)
    return rooms.get(rooms.idFromName(code) as never)
  }

  /** Calls a friend into a room of a game for a company. Null if there is no such friend or no place for them. */
  partyInvite(game: PartyId, from: number, ref: string, code: string, origin: string): Promise<Invited | null> {
    const key = `${game}:${from}:${ref}:${code}`
    const running = this.making.get(key)
    if (running) return running
    const made = this.makePartyInvite(game, from, ref, code, origin).finally(() => this.making.delete(key))
    this.making.set(key, made)
    return made
  }

  private async makePartyInvite(game: PartyId, from: number, ref: string, code: string, origin: string): Promise<Invited | null> {
    const party = this.parties[game]
    party.setOrigin(origin)
    const friend = this.people.friendBy(from, ref)
    if (!friend) return null
    const room = this.partyRoom(game, code)
    const info = await room.info()
    if (info?.status !== 'waiting' || info.full) return null
    // One invitation per friend, whatever the game.
    const earlier = this.arena.withdraw(from, friend.id)
    earlier.calls.push(...this.core.withdraw(from, friend.id), ...this.withdrawParties(from, friend.id, game))
    await room.clearDeclined(this.people.player(friend.id).nick)
    const { calls, sent } = party.invite(from, friend.id, code, Date.now())
    await this.rearm()
    let delivered = sent
    for (const call of calls) {
      const reply = await callTelegram(this.env, call)
      if (call.method !== 'sendMessage') continue
      const message = (reply.result as { message_id?: number } | undefined)?.message_id ?? null
      delivered = message !== null
      await this.send(party.delivered(code, friend.id, message, refused(reply)))
    }
    await this.drop(earlier)
    return { code, nick: this.people.player(friend.id).nick, sent: delivered }
  }

  /** False if the invitation is no longer open. */
  async partyDecline(game: PartyId, id: number, code: string): Promise<boolean> {
    const declined = this.parties[game].decline(id, code)
    if (!declined) return false
    await this.send(declined.calls)
    await this.partyRoom(game, code).setDeclined(declined.nick)
    return true
  }

  async partyReport(game: PartyId, report: PartyReport): Promise<void> {
    const calls = this.parties[game].report(report, Date.now())
    await this.rearm()
    await this.send(calls)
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
    const calls = [...this.core.alarm(Date.now()), ...this.arena.expire(Date.now()), ...this.everyParty((p) => p.expire(Date.now()))]
    if (this.arena.isOpen() && Date.now() >= this.pollAt) await this.poll()
    await this.rearm()
    await this.send(calls)
  }

  private async rearm(): Promise<void> {
    const times = [this.core.nextAlarm(), this.arena.nextExpiry(), ...this.everyParty((p) => [p.nextExpiry()]), this.arena.isOpen() ? this.pollAt : null].filter((t) => t !== null)
    const next = times.length ? Math.min(...times) : null
    if (next === null) await this.ctx.storage.deleteAlarm()
    else await this.ctx.storage.setAlarm(next)
  }

  private async send(calls: Call[]): Promise<void> {
    for (const call of calls) {
      const reply = await callTelegram(this.env, call)
      if (refused(reply)) this.people.seen(call.body.chat_id as number, false)
    }
  }
}

/** The player has blocked the bot or never started it. */
const refused = (reply: Reply) => reply.error_code === 403
