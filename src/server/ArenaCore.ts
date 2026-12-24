/**
 * The invitations to Head Bash that the bot delivers. The game itself lives elsewhere: its API makes the
 * lobbies and tells what happens in them. Pure and synchronous, like HubCore.
 */
import { actionButton, appButton, INVITE_MS, KEEP_MS, REPEAT_MS, type Call } from './HubCore'
import { NAMELESS, type People, type Store } from './People'

/** As the API gives it. `data` is not checked: it comes from another service. */
export interface ArenaEvent {
  id: number
  type: string
  code: string
  data: any
}

/** Whose message: the inviter's or the friend's. */
export type Side = 'from' | 'to'

interface Seat {
  slot: number
  name: string
  tgUserId?: number
}

/** A message of the bot that follows the lobby. */
interface Note {
  chat: number
  message: number | null
  text: string // what it says, or should say once its id is known
  keyboard: object[][]
  shown: string
}

interface Lobby {
  from: number
  to: number | null // null: whoever gets the link
  bot: string
  at: number
  status: 'open' | 'playing' | 'over'
  ended: boolean // nothing more to hear about it
  present: number[]
  told: boolean // the inviter knows that the friend has come
  notes: Partial<Record<Side, Note>>
  forgetAt: number
}

export const ARENA_URL = 'https://shumykr.github.io/head-bash/'
/** The short name of the Mini App in @BotFather. */
const ARENA_APP = 'arena'
/** A lobby this long without news is given up. */
const SILENT_MS = 3 * 60 * 60 * 1000
const NICK_MAX = 16

const roomUrl = (code: string) => `${ARENA_URL}?room=${code}`
const play = (code: string, text = '🎮 Грати') => appButton(text, roomUrl(code))
const mark = (note: Pick<Note, 'text' | 'keyboard'>) => note.text + JSON.stringify(note.keyboard)

export class ArenaCore {
  constructor(
    private readonly store: Store,
    private readonly people: People,
  ) {}

  /** The invitation just made for the same friend: a second tap means the same one. */
  pending(from: number, to: number | null, now: number): string | null {
    const code = this.store.get<string>(this.pair(from, to))
    const lobby = code ? this.lobby(code) : undefined
    return lobby?.status === 'open' && !lobby.ended && now - lobby.at < REPEAT_MS ? code! : null
  }

  /** Records an invitation into a lobby just made. The answer to each message goes to `delivered`. */
  invite(from: number, to: number | null, code: string, bot: string, now: number): { calls: { note: Side; call: Call }[] } {
    const inviter = this.people.player(from)
    const friend = to === null ? null : this.people.player(to)
    const blocked = friend?.blocked.includes(from) ?? false
    const lobby: Lobby = { from, to, bot, at: now, status: 'open', ended: false, present: [], told: false, notes: {}, forgetAt: now + INVITE_MS }
    const note = (chat: number, text: string, keyboard: object[][]): Note => ({ chat, message: null, text, keyboard, shown: mark({ text, keyboard }) })
    if (to !== null && friend!.canWrite && !blocked) {
      lobby.notes.to = note(to, `🚗 ${inviter.nick} кличе в Head Bash`, [[play(code), actionButton('Не зараз', `hn:${code}`)]])
    }
    // The inviter does not learn of a block.
    const sent = friend !== null && (friend.canWrite || blocked)
    const own = sent
      ? { text: `🚗 Head Bash: запрошення надіслано — ${friend.nick}`, keyboard: [[play(code), actionButton('Скасувати', `hx:${code}`)]] }
      : this.byLink(lobby, code)
    lobby.notes.from = note(from, own.text, own.keyboard)
    this.save(code, lobby)
    this.store.put(this.pair(from, to), code)
    const calls = (['to', 'from'] as const).flatMap((side) => {
      const n = lobby.notes[side]
      return n ? [{ note: side, call: { method: 'sendMessage', body: { chat_id: n.chat, text: n.text, reply_markup: { inline_keyboard: n.keyboard } } } }] : []
    })
    return { calls }
  }

  /** Telegram's answer to a message. `refused`: the friend does not let the bot write. */
  delivered(code: string, side: Side, message: number | null, refused = false): Call[] {
    const lobby = this.lobby(code)
    const note = lobby?.notes[side]
    if (!lobby || !note) return []
    if (refused) this.people.seen(note.chat, false)
    note.message = message
    if (message === null) {
      delete lobby.notes[side]
      if (side === 'to' && lobby.status === 'open' && !lobby.ended && lobby.notes.from) Object.assign(lobby.notes.from, this.byLink(lobby, code))
    }
    return this.update(code, lobby)
  }

  /** Ends the open invitation from one player to another. Links for new friends stay: they may be with different people. `cancel`: the lobbies to close. */
  withdraw(from: number, to: number | null): { calls: Call[]; cancel: string[] } {
    const code = to === null ? undefined : this.store.get<string>(this.pair(from, to))
    const calls = code ? this.close(code) : null
    return calls ? { calls, cancel: [code!] } : { calls: [], cancel: [] }
  }

  /** The friend cannot play now. Null if there is nothing to decline. */
  decline(id: number, code: string): Call[] | null {
    const lobby = this.lobby(code)
    if (!lobby || lobby.to !== id) return null
    const inviter = this.people.player(lobby.from)
    const { nick } = this.people.player(id)
    const calls = this.close(code, {
      to: { text: `${inviter.nick}: запрошення відхилено`, keyboard: [[actionButton('Не отримувати від цього гравця', `bl:${inviter.ref}`)]] },
      from: { text: `🚗 Head Bash: ${nick} зараз не може`, keyboard: [] },
    })
    return calls && [...calls, ...this.tell(lobby.from, `${nick}: зараз не можу грати`)]
  }

  /** The inviter has changed their mind. Null if there is nothing to cancel. */
  cancel(id: number, code: string): Call[] | null {
    return this.lobby(code)?.from === id ? this.close(code, { from: { text: '🚗 Head Bash: запрошення скасовано', keyboard: [] } }) : null
  }

  cursor(): string {
    return this.store.get<string>('arena:cursor') ?? '0'
  }

  events(events: ArenaEvent[], cursor: string, now: number): Call[] {
    const heard = Number(this.cursor())
    const calls = events.filter((e) => e.id > heard).flatMap((e) => {
      try {
        return this.hear(e, now)
      } catch (error) {
        // One broken event must not stop those after it.
        console.error('head bash event', e.id, error)
        return []
      }
    })
    if (Number(cursor) > heard) this.store.put('arena:cursor', cursor)
    return calls
  }

  /** Whether there is a lobby to hear about. */
  isOpen(): boolean {
    return this.lobbies().some(([, lobby]) => !lobby.ended)
  }

  expire(now: number): Call[] {
    const calls: Call[] = []
    for (const [code, lobby] of this.lobbies()) {
      if (now < lobby.forgetAt) continue
      if (lobby.ended) {
        this.store.delete(`arena:lobby:${code}`)
        const pair = this.pair(lobby.from, lobby.to)
        if (this.store.get<string>(pair) === code) this.store.delete(pair)
      } else {
        calls.push(...(this.close(code) ?? []))
        this.save(code, { ...this.lobby(code)!, ended: true, forgetAt: now + KEEP_MS })
      }
    }
    return calls
  }

  nextExpiry(): number | null {
    const times = this.lobbies().map(([, { forgetAt }]) => forgetAt)
    return times.length ? Math.min(...times) : null
  }

  private hear({ type, code, data }: ArenaEvent, now: number): Call[] {
    const lobby = this.lobby(code)
    if (!lobby || lobby.ended) return []
    const seats: Seat[] = Array.isArray(data?.players) ? data.players : []
    switch (type) {
      case 'lobby.player_joined': {
        const player: Seat | undefined = data?.player
        if (!player) return []
        if (player.tgUserId) lobby.present = [...lobby.present.filter((id) => id !== player.tgUserId), player.tgUserId]
        const tell = lobby.status === 'open' && !lobby.told && player.tgUserId !== lobby.from && !lobby.present.includes(lobby.from)
        this.save(code, { ...lobby, told: lobby.told || tell, forgetAt: Math.max(lobby.forgetAt, now + INVITE_MS) })
        return tell ? this.tell(lobby.from, `🔥 ${player.name} уже в грі Head Bash і чекає!`, [[play(code)]]) : []
      }
      case 'lobby.player_left':
        this.save(code, { ...lobby, present: lobby.present.filter((id) => id !== data?.player?.tgUserId) })
        return []
      case 'match.started':
        lobby.status = 'playing'
        return this.follow(code, lobby, seats, `🔥 Head Bash: матч триває\n${seats.map((s) => s.name).join(' — ')}`, [[play(code, '🎮 Відкрити гру')]], now)
      case 'match.finished': {
        lobby.status = 'over'
        const counted = data?.reason === 'score' || data?.reason === 'forfeit'
        if (counted) this.meet(seats, now)
        return this.follow(code, lobby, seats, counted ? result(seats, data) : '🚗 Head Bash: матч не зараховано', [], now)
      }
      case 'lobby.closed': {
        if (lobby.status === 'open') return this.close(code) ?? []
        if (lobby.status === 'playing') for (const note of Object.values(lobby.notes)) Object.assign(note, { text: '🚗 Head Bash: матч завершено', keyboard: [] })
        lobby.ended = true
        lobby.forgetAt = now + KEEP_MS
        return this.update(code, lobby)
      }
      default:
        return []
    }
  }

  /** Both messages show the match; the friend's one only if it is theirs. */
  private follow(code: string, lobby: Lobby, seats: Seat[], text: string, keyboard: object[][], now: number): Call[] {
    const { from, to } = lobby.notes
    if (from) Object.assign(from, { text, keyboard })
    if (to) Object.assign(to, seats.some((s) => s.tgUserId === lobby.to) ? { text, keyboard } : this.stale(lobby))
    lobby.forgetAt = now + SILENT_MS
    return this.update(code, lobby)
  }

  /** Those who finished a match are friends from now on. */
  private meet(seats: Seat[], now: number): void {
    const [a, b] = seats
    if (!a?.tgUserId || !b?.tgUserId || a.tgUserId === b.tgUserId) return
    for (const { tgUserId, name } of [a, b]) {
      const player = this.people.player(tgUserId!)
      if (player.nick === NAMELESS && name) this.people.save(tgUserId!, { ...player, nick: name.slice(0, NICK_MAX) })
    }
    this.people.befriend(a.tgUserId, b.tgUserId, now)
  }

  /** Ends an open invitation; null if it is not open. */
  private close(code: string, said: Partial<Record<Side, Pick<Note, 'text' | 'keyboard'>>> = {}): Call[] | null {
    const lobby = this.lobby(code)
    if (!lobby || lobby.status !== 'open' || lobby.ended) return null
    if (lobby.notes.to) Object.assign(lobby.notes.to, said.to ?? this.stale(lobby))
    if (lobby.notes.from) Object.assign(lobby.notes.from, said.from ?? { text: '🚗 Head Bash: запрошення вже неактуальне', keyboard: [] })
    lobby.ended = true
    return this.update(code, lobby)
  }

  private stale = (lobby: Lobby) => ({ text: `${this.people.player(lobby.from).nick}: запрошення вже неактуальне`, keyboard: [] })

  /** What the inviter reads when the link is theirs to send. */
  private byLink(lobby: Lobby, code: string): Pick<Note, 'text' | 'keyboard'> {
    const link = encodeURIComponent(`https://t.me/${lobby.bot}/${ARENA_APP}?startapp=l_${code}`)
    const share = `url=${link}&text=${encodeURIComponent('🚗 Гайда в Head Bash!')}`
    const text =
      lobby.to === null
        ? '🚗 Head Bash: надішліть другові посилання й заходьте в кімнату.'
        : `🚗 Head Bash: бот ще не може писати гравцю ${this.people.player(lobby.to).nick}. Надішліть посилання самі.`
    return { text, keyboard: [[{ text: '📨 Надіслати', url: `https://t.me/share/url?${share}` }], [play(code), actionButton('Скасувати', `hx:${code}`)]] }
  }

  private tell(id: number, text: string, keyboard: object[][] = []): Call[] {
    if (!this.people.player(id).canWrite) return []
    return [{ method: 'sendMessage', body: { chat_id: id, text, reply_markup: { inline_keyboard: keyboard } } }]
  }

  /** Saves the lobby and edits the messages that say something else. */
  private update(code: string, lobby: Lobby): Call[] {
    const calls: Call[] = []
    for (const side of ['to', 'from'] as const) {
      const note = lobby.notes[side]
      if (!note || note.message === null || mark(note) === note.shown) continue
      note.shown = mark(note)
      calls.push({ method: 'editMessageText', body: { chat_id: note.chat, message_id: note.message, text: note.text, reply_markup: { inline_keyboard: note.keyboard } } })
    }
    this.save(code, lobby)
    return calls
  }

  private lobbies = () => this.store.list<Lobby>('arena:lobby:').map(([key, lobby]) => [key.slice('arena:lobby:'.length), lobby] as const)
  private lobby = (code: string) => this.store.get<Lobby>(`arena:lobby:${code}`)
  private save = (code: string, lobby: Lobby) => this.store.put(`arena:lobby:${code}`, lobby)
  private pair = (from: number, to: number | null) => `arena:pair:${from}:${to ?? 'new'}`
}

function result(seats: Seat[], { winner, scores }: { winner?: Seat | null; scores?: unknown }): string {
  const head = winner?.name ? `🏆 Head Bash: перемога — ${winner.name}` : '🤝 Head Bash: нічия'
  const names = seats.map((s) => s.name)
  return `${head}\n${Array.isArray(scores) ? `${names[0]} ${scores[0]}:${scores[1]} ${names[1]}` : names.join(' — ')}`
}
