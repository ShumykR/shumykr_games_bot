/**
 * Who has played with whom, and the invitations the bot delivers.
 * Pure and synchronous over a key-value store: returns the Bot API calls to make. Telegram ids stay
 * inside; everyone else sees a random `ref`.
 */
import type { MapId, PlayerId, Rng } from '../engine'
import { getMap } from '../maps'
import type { Friend, Profile, RoomInfo } from '../shared/protocol'

export interface Store {
  get<T>(key: string): T | undefined
  put(key: string, value: unknown): void
  delete(key: string): void
  list<T>(prefix: string): [string, T][]
}

export interface Call {
  method: string
  body: Record<string, unknown>
}

export interface Who extends Profile {
  id: number | null // null outside Telegram
  online: boolean
}

/** The state of a friends' room. Safe to repeat. */
export interface RoomReport {
  code: string
  mapId: MapId
  status: RoomInfo['status']
  players: [Who | null, Who | null]
  winner: PlayerId | 'draw' | null
}

interface Player {
  ref: string
  nick: string
  avatar: number
  canWrite: boolean
  friends: { id: number; at: number; mapId: MapId }[] // latest first
  blocked: number[]
}

interface Invite {
  from: number
  to: number
  mapId: MapId
  at: number
  sent: boolean
  seated: boolean // the inviter has taken their seat
  status: 'open' | 'playing' | 'over' | 'closed'
  message: number | null
  text: string // what the message says, or should say once its id is known
  shown: string
  forgetAt: number
}

interface Room {
  status: RoomInfo['status']
  forgetAt: number
}

export const INVITE_MS = 60 * 60 * 1000 // as long as an unstarted room lives
const KEEP_MS = 24 * 60 * 60 * 1000
/** A second tap within this time means the same invitation. */
const REPEAT_MS = 60 * 1000
const FRIENDS_KEPT = 30
const REF_ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789'
const REF_LENGTH = 12

const appButton = (text: string, url: string) => ({ text, web_app: { url } })
const actionButton = (text: string, data: string) => ({ text, callback_data: data })
const mapName = (id: MapId) => getMap(id).name.uk

export class HubCore {
  constructor(
    private readonly store: Store,
    private readonly rng: Rng,
  ) {}

  /** The address of the game, for buttons in messages that no request asked for. */
  setOrigin(origin: string): void {
    if (this.origin() !== origin) this.store.put('origin', origin)
  }

  /** `canWrite`: whether the player lets the bot write to them, if that is known. */
  seen(id: number, canWrite?: boolean): void {
    const player = this.player(id)
    if (canWrite === undefined || player.canWrite === canWrite) return
    this.save(id, { ...player, canWrite })
  }

  friends(id: number): Friend[] {
    return (this.find(id)?.friends ?? []).map((f) => {
      const { ref, nick, avatar, canWrite } = this.player(f.id)
      return { ref, nick, avatar, reachable: canWrite }
    })
  }

  /** Whom `ref` means to `from`, or null if they are not friends. `pending` is the room of an invitation just made. */
  prepare(from: number, ref: string, now: number): { to: number; nick: string; mapId: MapId; pending?: string; sent?: boolean } | null {
    const friend = this.friendBy(from, ref)
    if (!friend) return null
    const code = this.store.get<string>(this.pair(from, friend.id))
    const invite = code ? this.invitation(code) : undefined
    const pending = invite?.status === 'open' && now - invite.at < REPEAT_MS ? { pending: code!, sent: invite.sent } : {}
    return { to: friend.id, nick: this.player(friend.id).nick, mapId: friend.mapId, ...pending }
  }

  /** Records an invitation into an existing room. The result of its `sendMessage` goes to `delivered`. */
  invite(from: number, to: number, code: string, mapId: MapId, now: number): { calls: Call[]; sent: boolean } {
    // One seat is free and one call per friend is enough: whatever was sent before is withdrawn.
    const calls = this.close(code)
    const earlier = this.store.get<string>(this.pair(from, to))
    if (earlier) calls.push(...this.close(earlier))
    const inviter = this.player(from)
    const friend = this.player(to)
    const blocked = friend.blocked.includes(from)
    const text = `⚔️ ${inviter.nick} кличе в Conquest\nМапа: ${mapName(mapId)}`
    const sent = blocked || friend.canWrite // The inviter does not learn of a block.
    const invite: Invite = { from, to, mapId, at: now, sent, seated: false, status: 'open', message: null, text, shown: text, forgetAt: now + INVITE_MS }
    this.store.put(`invite:${code}`, invite)
    this.store.put(this.pair(from, to), code)
    if (sent && !blocked) {
      calls.push({
        method: 'sendMessage',
        body: { chat_id: to, text, reply_markup: { inline_keyboard: [[appButton('⚔️ Грати', this.roomUrl(code)), actionButton('Не зараз', `no:${code}`)]] } },
      })
    }
    return { calls, sent }
  }

  /** Telegram's answer to the invitation. `refused`: the friend does not let the bot write. */
  delivered(code: string, message: number | null, refused = false): Call[] {
    const invite = this.invitation(code)
    if (!invite) return []
    if (refused) this.seen(invite.to, false)
    this.store.put(`invite:${code}`, { ...invite, message, sent: message !== null })
    return message === null ? [] : this.edit(code)
  }

  /** The friend cannot play now. Null if there is nothing to decline. */
  decline(id: number, code: string): { calls: Call[]; from: number; nick: string } | null {
    const invite = this.invitation(code)
    if (!invite || invite.to !== id || invite.status !== 'open') return null
    const inviter = this.player(invite.from)
    const calls = this.close(code, `${inviter.nick}: запрошення відхилено`, [[actionButton('Не отримувати від цього гравця', `bl:${inviter.ref}`)]])
    return { calls, from: invite.from, nick: this.player(id).nick }
  }

  /** Stops or resumes invitations from a friend; answers in the message whose button was pressed. */
  block(id: number, ref: string, on: boolean, message: number): Call | null {
    const friend = this.friendBy(id, ref)
    if (!friend) return null
    const player = this.player(id)
    const rest = player.blocked.filter((b) => b !== friend.id)
    this.save(id, { ...player, blocked: on ? [...rest, friend.id] : rest })
    const { nick } = this.player(friend.id)
    return {
      method: 'editMessageText',
      body: {
        chat_id: id,
        message_id: message,
        text: on ? `${nick}: запрошення більше не надходитимуть` : `${nick}: запрошення знову надходитимуть`,
        reply_markup: { inline_keyboard: [[on ? actionButton('Отримувати знову', `ub:${ref}`) : actionButton('Не отримувати', `bl:${ref}`)]] },
      },
    }
  }

  /** Tells a player who is not in the game. */
  tell(id: number, text: string, code: string): Call[] {
    if (!this.player(id).canWrite) return []
    return [{ method: 'sendMessage', body: { chat_id: id, text, reply_markup: { inline_keyboard: [[appButton('🎮 Відкрити гру', this.roomUrl(code))]] } } }]
  }

  report(r: RoomReport, now: number): Call[] {
    for (const who of r.players) {
      if (!who || who.id === null) continue
      const player = this.player(who.id)
      if (player.nick !== who.nick || player.avatar !== who.avatar) this.save(who.id, { ...player, nick: who.nick, avatar: who.avatar })
    }
    const before = this.store.get<Room>(`room:${r.code}`)?.status
    if (before !== r.status) this.store.put(`room:${r.code}`, { status: r.status, forgetAt: now + KEEP_MS } satisfies Room)

    const [a, b] = r.players
    if (r.status === 'over' && before !== 'over' && a && b && a.id !== null && b.id !== null && a.id !== b.id) {
      this.befriend(a.id, b.id, r.mapId, now)
      this.befriend(b.id, a.id, r.mapId, now)
    }

    const calls = this.follow(r, now)
    if (r.status === 'playing' && (before === undefined || before === 'waiting')) {
      for (const [who, other] of [[a, b], [b, a]]) {
        if (who && other && who.id !== null && !who.online) calls.push(...this.tell(who.id, `🔥 ${other.nick} уже в грі, партія почалася!`, r.code))
      }
    }
    return calls
  }

  alarm(now: number): Call[] {
    const calls: Call[] = []
    for (const [key, invite] of this.store.list<Invite>('invite:')) {
      if (now < invite.forgetAt) continue
      const code = key.slice('invite:'.length)
      calls.push(...this.close(code))
      this.store.delete(key)
      if (this.store.get<string>(this.pair(invite.from, invite.to)) === code) this.store.delete(this.pair(invite.from, invite.to))
    }
    for (const [key, room] of this.store.list<Room>('room:')) if (now >= room.forgetAt) this.store.delete(key)
    return calls
  }

  nextAlarm(): number | null {
    const times = [...this.store.list<Invite>('invite:'), ...this.store.list<Room>('room:')].map(([, { forgetAt }]) => forgetAt)
    return times.length ? Math.min(...times) : null
  }

  /** Keeps the message of an invitation in step with its room. */
  private follow(r: RoomReport, now: number): Call[] {
    const invite = this.invitation(r.code)
    if (!invite || invite.status === 'closed') return []
    const has = (id: number) => r.players.some((p) => p?.id === id)
    if (r.status === 'waiting') {
      if (invite.status !== 'open') return []
      if (invite.seated && !has(invite.from)) return this.close(r.code)
      if (!invite.seated && has(invite.from)) this.store.put(`invite:${r.code}`, { ...invite, seated: true })
      return []
    }
    if (!has(invite.from) || !has(invite.to)) return this.close(r.code)
    const names = r.players.map((p) => p!.nick)
    const result = r.winner === null || r.winner === 'draw' ? '🤝 Conquest: нічия' : `🏆 Conquest: перемога — ${names[r.winner]}`
    const text = `${r.status === 'playing' ? '🔥 Conquest: партія триває' : result}\n${names.join(' — ')}`
    this.store.put(`invite:${r.code}`, { ...invite, status: r.status, text, forgetAt: now + KEEP_MS } satisfies Invite)
    return this.edit(r.code, r.status === 'playing' ? [[appButton('🎮 Відкрити гру', this.roomUrl(r.code))]] : [])
  }

  /** Ends an open invitation. */
  private close(code: string, text?: string, keyboard: object[][] = []): Call[] {
    const invite = this.invitation(code)
    if (invite?.status !== 'open') return []
    const said = text ?? `${this.player(invite.from).nick}: запрошення вже неактуальне`
    this.store.put(`invite:${code}`, { ...invite, status: 'closed', text: said } satisfies Invite)
    return this.edit(code, keyboard)
  }

  private edit(code: string, keyboard: object[][] = []): Call[] {
    const invite = this.invitation(code)!
    if (invite.message === null || invite.text === invite.shown) return []
    this.store.put(`invite:${code}`, { ...invite, shown: invite.text })
    return [{ method: 'editMessageText', body: { chat_id: invite.to, message_id: invite.message, text: invite.text, reply_markup: { inline_keyboard: keyboard } } }]
  }

  private befriend(id: number, friend: number, mapId: MapId, at: number): void {
    const player = this.player(id)
    const rest = player.friends.filter((f) => f.id !== friend)
    this.save(id, { ...player, friends: [{ id: friend, at, mapId }, ...rest].slice(0, FRIENDS_KEPT) })
  }

  private friendBy(id: number, ref: string) {
    const friend = this.store.get<number>(`ref:${ref}`)
    return friend === undefined ? undefined : this.find(id)?.friends.find((f) => f.id === friend)
  }

  private find = (id: number) => this.store.get<Player>(`player:${id}`)

  private player(id: number): Player {
    const known = this.find(id)
    if (known) return known
    const ref = Array.from({ length: REF_LENGTH }, () => REF_ALPHABET[Math.floor(this.rng() * REF_ALPHABET.length)]).join('')
    const player: Player = { ref, nick: 'Гравець', avatar: 0, canWrite: false, friends: [], blocked: [] }
    this.store.put(`ref:${ref}`, id)
    this.save(id, player)
    return player
  }

  private save = (id: number, player: Player) => this.store.put(`player:${id}`, player)
  private invitation = (code: string) => this.store.get<Invite>(`invite:${code}`)
  private pair = (from: number, to: number) => `pair:${from}:${to}`
  private origin = () => this.store.get<string>('origin') ?? ''
  private roomUrl = (code: string) => `${this.origin()}/r/${code}`
}
