/**
 * The invitations to a game for a company that the bot delivers. A room has many seats, so calling one friend leaves
 * the calls to the others; blocks and permissions are those of People. Pure and synchronous, like HubCore.
 */
import { actionButton, appButton, INVITE_MS, KEEP_MS, REPEAT_MS, type Call } from './HubCore'
import type { People, Store } from './People'
import type { PartyReport } from './party'

interface Invite {
  from: number
  to: number
  code: string
  message: number | null
  text: string // what the message says, or should say once its id is known
  shown: string
  open: boolean
  forgetAt: number
}

/** `keys` and `button` are in stored rooms and in messages people have: never change them. */
export interface PartyGame {
  text: (nick: string) => string
  emoji: string
  path: string // of a room, before its code
  keys: { invite: string; pair: string; room: string }
  button: string // declines
}

export const PARTY_GAMES = {
  phone: { text: (nick) => `📞 ${nick} кличе в Зламаний телефон`, emoji: '📞', path: '/phone/r/', keys: { invite: 'pinv:', pair: 'ppair:', room: 'proom:' }, button: 'pn' },
  sub: { text: (nick) => `⚓ ${nick} кличе в Тихий хід`, emoji: '⚓', path: '/sub/r/', keys: { invite: 'sinv:', pair: 'spair:', room: 'sroom:' }, button: 'sn' },
  bear: { text: (nick) => `🐻 ${nick} кличе на велосипед до ведмедя`, emoji: '🐻', path: '/bear/r/', keys: { invite: 'binv:', pair: 'bpair:', room: 'broom:' }, button: 'bn' },
  crowd: { text: (nick) => `🎪 ${nick} кличе загубитися в натовпі на ярмарку`, emoji: '🎪', path: '/crowd/r/', keys: { invite: 'cinv:', pair: 'cpair:', room: 'croom:' }, button: 'cn' },
  rail: { text: (nick) => `🚂 ${nick} кличе класти колію перед потягом`, emoji: '🚂', path: '/rail/r/', keys: { invite: 'kinv:', pair: 'kpair:', room: 'kroom:' }, button: 'kn' },
  kitchen: { text: (nick) => `🍲 ${nick} кличе на зламану кухню`, emoji: '🍲', path: '/kitchen/r/', keys: { invite: 'zinv:', pair: 'zpair:', room: 'zroom:' }, button: 'zn' },
} satisfies Record<string, PartyGame>
export type PartyId = keyof typeof PARTY_GAMES

const STALE = 'запрошення вже неактуальне'

export class PartyInvites {
  constructor(
    private readonly store: Store,
    private readonly people: People,
    private readonly game: PartyGame,
  ) {}

  setOrigin(origin: string): void {
    if (this.store.get<string>('origin') !== origin) this.store.put('origin', origin)
  }

  /** Records an invitation into an existing room. The result of its `sendMessage` goes to `delivered`. */
  invite(from: number, to: number, code: string, now: number): { calls: Call[]; sent: boolean } {
    const friend = this.people.player(to)
    // A friend who holds a live message into this room, from this player lately or from another one, needs no second.
    const earlier = this.find(code, to)
    const reaches = earlier?.open && friend.canWrite && !friend.blocked.includes(earlier.from) && !friend.blocked.includes(from)
    const under = earlier?.message !== null // Telegram took it
    if (reaches && under && (earlier!.from !== from || now - (earlier!.forgetAt - INVITE_MS) < REPEAT_MS)) return { calls: [], sent: true }
    // The record of this room is written anew: the old message must lose its buttons first.
    const calls = [...this.withdraw(from, to), ...(earlier?.open && earlier.from !== from ? this.close(earlier) : [])]
    if (earlier && earlier.from !== from) this.store.delete(this.pair(earlier.from, to))
    const inviter = this.people.player(from)
    const blocked = friend.blocked.includes(from)
    const sent = blocked || friend.canWrite // The inviter does not learn of a block.
    const text = this.game.text(inviter.nick)
    this.save({ from, to, code, message: null, text, shown: text, open: true, forgetAt: now + INVITE_MS })
    this.store.put(this.pair(from, to), code)
    if (sent && !blocked) {
      const url = `${this.store.get<string>('origin') ?? ''}${this.game.path}${code}`
      calls.push({ method: 'sendMessage', body: { chat_id: to, text, reply_markup: { inline_keyboard: [[appButton(`${this.game.emoji} Грати`, url), actionButton('Не зараз', `${this.game.button}:${code}`)]] } } })
    }
    return { calls, sent }
  }

  delivered(code: string, to: number, message: number | null, refused: boolean): Call[] {
    const invite = this.find(code, to)
    if (!invite) return []
    if (refused) this.people.seen(to, false)
    this.save({ ...invite, message })
    return message === null ? [] : this.edit({ ...invite, message })
  }

  /** The friend cannot play now. Null if there is nothing to decline. */
  decline(id: number, code: string): { calls: Call[]; nick: string } | null {
    const invite = this.find(code, id)
    if (!invite?.open) return null
    const inviter = this.people.player(invite.from)
    const calls = this.close(invite, `${inviter.nick}: запрошення відхилено`, [[actionButton('Не отримувати від цього гравця', `bl:${inviter.ref}`)]])
    return { calls, nick: this.people.player(id).nick }
  }

  /** Ends the open invitation from one player to another, if there is one. */
  withdraw(from: number, to: number): Call[] {
    const code = this.store.get<string>(this.pair(from, to))
    const invite = code ? this.find(code, to) : undefined
    return invite?.open && invite.from === from ? this.close(invite) : []
  }

  report(r: PartyReport, now: number): Call[] {
    for (const who of r.players) {
      this.people.rename(who.id, who)
    }
    const key = this.game.keys.room + r.code
    const before = this.store.get<{ status: PartyReport['status'] }>(key)?.status
    this.store.put(key, { status: r.status, forgetAt: now + KEEP_MS })
    if (r.status === 'over' && before !== 'over') {
      // Two seats of one account are one friend.
      const ids = [...new Set(r.players.map((p) => p.id))]
      ids.forEach((a, i) => ids.slice(i + 1).forEach((b) => this.people.befriend(a, b, now)))
    }
    if (r.status !== 'playing' && !r.full) return []
    return this.invites().flatMap((i) => (i.code === r.code && i.open ? this.close(i) : []))
  }

  expire(now: number): Call[] {
    const calls: Call[] = []
    for (const invite of this.invites()) {
      if (now < invite.forgetAt) continue
      if (invite.open) calls.push(...this.close(invite))
      this.store.delete(this.key(invite.code, invite.to))
      if (this.store.get<string>(this.pair(invite.from, invite.to)) === invite.code) this.store.delete(this.pair(invite.from, invite.to))
    }
    for (const [key, room] of this.store.list<{ forgetAt: number }>(this.game.keys.room)) if (now >= room.forgetAt) this.store.delete(key)
    return calls
  }

  nextExpiry(): number | null {
    const times = [...this.invites(), ...this.store.list<{ forgetAt: number }>(this.game.keys.room).map(([, room]) => room)].map((i) => i.forgetAt)
    return times.length ? Math.min(...times) : null
  }

  private close(invite: Invite, text?: string, keyboard: object[][] = []): Call[] {
    const closed = { ...invite, open: false, text: text ?? `${this.people.player(invite.from).nick}: ${STALE}` }
    this.save(closed)
    return this.edit(closed, keyboard)
  }

  private edit(invite: Invite, keyboard: object[][] = []): Call[] {
    if (invite.message === null || invite.text === invite.shown) return []
    this.save({ ...invite, shown: invite.text })
    return [{ method: 'editMessageText', body: { chat_id: invite.to, message_id: invite.message, text: invite.text, reply_markup: { inline_keyboard: keyboard } } }]
  }

  private invites = () => this.store.list<Invite>(this.game.keys.invite).map(([, invite]) => invite)
  private find = (code: string, to: number) => this.store.get<Invite>(this.key(code, to))
  private save = (invite: Invite) => this.store.put(this.key(invite.code, invite.to), invite)
  private key = (code: string, to: number) => `${this.game.keys.invite}${code}:${to}`
  private pair = (from: number, to: number) => `${this.game.keys.pair}${from}:${to}`
}
