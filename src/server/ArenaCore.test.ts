import { describe, expect, it } from 'vitest'
import { seededRng } from '../engine/testRng'
import { ArenaCore, type ArenaEvent } from './ArenaCore'
import { INVITE_MS, type Call } from './HubCore'
import { People } from './People'
import { memory } from './testStore'

const T0 = 1_000_000
const ANN = 5_000_000_001
const BOB = 5_000_000_002
const EVE = 5_000_000_003
const CODE = 'K7Q2M'
const BOT = 'shumykr_games_bot'
const ROOM = 'https://shumykr.github.io/head-bash/?room=K7Q2M'

const p = (slot: number, name: string, tgUserId?: number) => ({ slot, name, ...(tgUserId ? { tgUserId } : {}) })
const ann = p(0, 'Анна', ANN)
const bob = p(1, 'Богдан', BOB)

const buttons = (call: Call) => ((call.body.reply_markup as any)?.inline_keyboard ?? []).flat()
const text = (call: Call) => call.body.text as string
const to = (calls: Call[], id: number) => calls.filter((c) => c.body.chat_id === id)

/** Ann and Bob are friends, and both let the bot write. */
function make() {
  const store = memory()
  const people = new People(store, seededRng(1))
  for (const [id, nick] of [[ANN, 'Анна'], [BOB, 'Богдан']] as const) people.save(id, { ...people.player(id), nick, canWrite: true })
  people.befriend(ANN, BOB, T0)
  const core = new ArenaCore(store, people)
  let last = 0
  const event = (type: string, data: object = {}, code = CODE): ArenaEvent => ({ id: ++last, type, code, data })
  const hear = (now: number, ...events: ArenaEvent[]) => core.events(events, String(last), now)
  const started = (players = [ann, bob]) => event('match.started', { players })
  const finished = (over: object = {}) => event('match.finished', { winner: bob, scores: [3, 5], reason: 'score', players: [ann, bob], ...over })
  return { core, people, store, event, hear, started, finished }
}

/** Ann calls Bob; Telegram delivers message 77 to him and 78 to her. */
function invited(friend: number | null = BOB) {
  const all = make()
  const { calls } = all.core.invite(ANN, friend, CODE, BOT, T0)
  all.core.delivered(CODE, 'to', 77)
  all.core.delivered(CODE, 'from', 78)
  return { ...all, calls }
}

describe('calling to Head Bash', () => {
  it('writes to the friend and to the inviter, each with one tap to enter', () => {
    const { calls } = invited()
    expect(calls.map((c) => c.note)).toEqual(['to', 'from'])
    const [friend, inviter] = calls.map((c) => c.call)
    expect(friend).toMatchObject({ method: 'sendMessage', body: { chat_id: BOB, text: '🚗 Анна кличе в Head Bash' } })
    expect(buttons(friend)).toEqual([{ text: '🎮 Грати', web_app: { url: ROOM } }, { text: 'Не зараз', callback_data: 'hn:K7Q2M' }])
    expect(inviter).toMatchObject({ method: 'sendMessage', body: { chat_id: ANN } })
    expect(text(inviter)).toContain('Богдан')
    expect(buttons(inviter)).toEqual([{ text: '🎮 Грати', web_app: { url: ROOM } }, { text: 'Скасувати', callback_data: 'hx:K7Q2M' }])
    for (const { body } of [friend, inviter]) expect(body.text + JSON.stringify(body.reply_markup)).not.toMatch(/500000000/)
  })

  it('gives a link to send to a new friend, or to one the bot may not write to', () => {
    const link = (call: Call) => new URL(buttons(call).find((b: any) => b.url).url)
    const fresh = invited(null).calls
    expect(fresh.map((c) => c.note)).toEqual(['from'])
    expect(link(fresh[0].call).origin + link(fresh[0].call).pathname).toBe('https://t.me/share/url')
    expect(buttons(fresh[0].call)[0].url).not.toContain('+') // some apps show it as is
    expect(link(fresh[0].call).searchParams.get('url')).toBe('https://t.me/shumykr_games_bot/arena?startapp=l_K7Q2M')

    const { core, people } = make()
    people.seen(BOB, false)
    const { calls } = core.invite(ANN, BOB, CODE, BOT, T0)
    expect(calls.map((c) => c.note)).toEqual(['from'])
    expect(link(calls[0].call).searchParams.get('url')).toContain('startapp=l_K7Q2M')
  })

  it('a friend who turns out to have blocked the bot: the inviter gets the link instead', () => {
    const { core, people } = make()
    core.invite(ANN, BOB, CODE, BOT, T0)
    core.delivered(CODE, 'to', null, true)
    expect(people.friends(ANN)[0].reachable).toBe(false)
    const [fix] = core.delivered(CODE, 'from', 78)
    expect(fix).toMatchObject({ method: 'editMessageText', body: { chat_id: ANN, message_id: 78 } })
    expect(buttons(fix).some((b: any) => b.url)).toBe(true)
  })

  it('a block is silent', () => {
    const usual = invited().calls[1].call
    const { core, people } = make()
    people.save(BOB, { ...people.player(BOB), blocked: [ANN] })
    const { calls } = core.invite(ANN, BOB, CODE, BOT, T0)
    expect(calls).toEqual([{ note: 'from', call: usual }])
  })

  it('a double tap finds the same invitation', () => {
    const { core } = invited()
    expect(core.pending(ANN, BOB, T0 + 5000)).toBe(CODE)
    expect(core.pending(ANN, BOB, T0 + 61_000)).toBeNull()
    expect(core.pending(ANN, null, T0 + 5000)).toBeNull()
    expect(core.pending(BOB, ANN, T0 + 5000)).toBeNull()
  })

  it('links for new friends live side by side: they go to different people', () => {
    const { core } = invited(null)
    expect(core.withdraw(ANN, null)).toEqual({ calls: [], cancel: [] })
    core.invite(ANN, null, 'ZZZZZ', BOT, T0 + 61_000)
    expect(core.cancel(ANN, CODE)).toHaveLength(1)
  })

  it('a new call withdraws the earlier one, but not a match', () => {
    const { core } = invited()
    const { calls, cancel } = core.withdraw(ANN, BOB)
    expect(cancel).toEqual([CODE])
    expect(calls.map((c) => c.body.message_id)).toEqual([77, 78])
    expect(calls.flatMap(buttons)).toEqual([])
    expect(core.withdraw(ANN, BOB)).toEqual({ calls: [], cancel: [] })
    const other = invited()
    other.hear(T0 + 1, other.started())
    expect(other.core.withdraw(ANN, BOB)).toEqual({ calls: [], cancel: [] })
  })
})

describe('the match', () => {
  it('is followed in both messages, also a rematch', () => {
    const { core, hear, started, finished } = invited()
    const playing = hear(T0 + 1, started())
    expect(playing.map((c) => [c.method, c.body.message_id])).toEqual([['editMessageText', 77], ['editMessageText', 78]])
    expect(text(playing[0])).toContain('🔥 Head Bash: матч триває')
    const over = hear(T0 + 2, finished())
    expect(over).toHaveLength(2)
    expect(text(over[0])).toBe('🏆 Head Bash: перемога — Богдан\nАнна 3:5 Богдан')
    expect(over.flatMap(buttons)).toEqual([])
    expect(core.isOpen()).toBe(true)
    expect(hear(T0 + 3, started())).toHaveLength(2)
    expect(text(hear(T0 + 4, finished({ reason: 'forfeit', winner: ann }))[0])).toContain('перемога — Анна')
  })

  it('makes friends of strangers, and names those the bot has not met', () => {
    const { people, hear, finished } = invited(null)
    hear(T0 + 1, finished({ players: [ann, p(1, 'Єва', EVE)], winner: ann }))
    expect(people.friends(ANN).map((f) => f.nick)).toEqual(['Єва', 'Богдан'])
    expect(people.friends(EVE).map((f) => f.nick)).toEqual(['Анна'])
  })

  it('that did not count has no winner and makes no friends', () => {
    for (const reason of ['desync', 'aborted']) {
      const { people, hear, finished } = invited(null)
      const calls = hear(T0 + 1, finished({ reason, winner: null, scores: null, players: [ann, p(1, 'Єва', EVE)] }))
      expect(text(calls[0])).toContain('не зараховано')
      expect(people.friends(EVE)).toEqual([])
    }
  })

  it('makes no friends of one account on two devices, or of a player without Telegram', () => {
    const { people, hear, finished } = invited(null)
    hear(T0 + 1, finished({ players: [ann, p(1, 'Анна 2', ANN)] }), finished({ players: [ann, p(1, 'Гість')] }))
    expect(people.friends(ANN).map((f) => f.nick)).toEqual(['Богдан'])
  })

  it('of somebody else ends the friend’s invitation without naming them', () => {
    const { hear, started } = invited()
    const [call] = to(hear(T0 + 1, started([ann, p(1, 'Єва', EVE)])), BOB)
    expect(text(call)).toContain('неактуальне')
    expect(text(call)).not.toContain('Єва')
  })

  it('catches up if the players were faster than Telegram', () => {
    const { core, hear, started } = make()
    core.invite(ANN, BOB, CODE, BOT, T0)
    expect(hear(T0 + 1, started())).toEqual([])
    expect(text(core.delivered(CODE, 'to', 77)[0])).toContain('триває')
    expect(core.delivered(CODE, 'to', 77)).toEqual([])
  })
})

describe('waiting', () => {
  it('the inviter who is away hears once that the friend has come', () => {
    const { hear, event } = invited()
    const calls = hear(T0 + 1, event('lobby.player_joined', { player: { ...bob, slot: 0 } }))
    expect(calls).toMatchObject([{ method: 'sendMessage', body: { chat_id: ANN } }])
    expect(text(calls[0])).toContain('Богдан')
    expect(buttons(calls[0])[0].web_app.url).toBe(ROOM)
    expect(hear(T0 + 2, event('lobby.player_left', { player: bob }), event('lobby.player_joined', { player: bob }))).toEqual([])
  })

  it('the inviter who is there is left alone', () => {
    const { hear, event } = invited()
    expect(hear(T0 + 1, event('lobby.player_joined', { player: ann }), event('lobby.player_joined', { player: bob }))).toEqual([])
  })

  it('an invitation does not go out while players are still coming', () => {
    const { core, hear, event } = invited()
    hear(T0 + INVITE_MS - 1, event('lobby.player_joined', { player: ann }))
    core.expire(T0 + INVITE_MS)
    expect(core.isOpen()).toBe(true)
  })

  it('only the friend declines, and may then stop the invitations', () => {
    const { core, people } = invited()
    expect(core.decline(ANN, CODE)).toBeNull()
    expect(core.decline(EVE, CODE)).toBeNull()
    const calls = core.decline(BOB, CODE)!
    expect(buttons(to(calls, BOB)[0])[0].callback_data).toBe(`bl:${people.player(ANN).ref}`)
    // A new message, because an edit makes no sound.
    expect(to(calls, ANN).map((c) => c.method)).toEqual(['editMessageText', 'sendMessage'])
    expect(text(to(calls, ANN)[1])).toBe('Богдан: зараз не можу грати')
    expect(core.decline(BOB, CODE)).toBeNull()
    expect(core.isOpen()).toBe(false)
  })

  it('only the inviter cancels', () => {
    const { core } = invited()
    expect(core.cancel(BOB, CODE)).toBeNull()
    expect(core.cancel(ANN, CODE)!.map((c) => c.body.message_id)).toEqual([77, 78])
    expect(core.cancel(ANN, CODE)).toBeNull()
  })

  it('ends with the lobby; a result stays', () => {
    const open = invited()
    const calls = open.hear(T0 + 1, open.event('lobby.closed', { reason: 'expired' }))
    expect(calls).toHaveLength(2)
    expect(calls.flatMap(buttons)).toEqual([])
    expect(open.core.isOpen()).toBe(false)
    const played = invited()
    played.hear(T0 + 1, played.finished())
    expect(played.hear(T0 + 2, played.event('lobby.closed', { reason: 'empty' }))).toEqual([])
    expect(played.core.isOpen()).toBe(false)
  })

  it('goes out after an hour, a silent match after three, and is forgotten', () => {
    const { core } = invited()
    expect(core.nextExpiry()).toBe(T0 + INVITE_MS)
    expect(core.expire(T0 + INVITE_MS - 1)).toEqual([])
    expect(core.expire(T0 + INVITE_MS)).toHaveLength(2)
    expect(core.isOpen()).toBe(false)
    core.expire(T0 + 100 * INVITE_MS)
    expect(core.nextExpiry()).toBeNull()

    const match = invited()
    match.hear(T0, match.finished())
    match.core.expire(T0 + 3 * INVITE_MS - 1)
    expect(match.core.isOpen()).toBe(true)
    expect(match.core.expire(T0 + 3 * INVITE_MS)).toEqual([])
    expect(match.core.isOpen()).toBe(false)
  })
})

describe('the events', () => {
  it('are not heard twice', () => {
    const { core, started, finished } = invited()
    const events = [started(), finished()]
    expect(core.events(events, '2', T0)).toHaveLength(4)
    expect(core.cursor()).toBe('2')
    expect(core.events(events, '2', T0)).toEqual([])
  })

  it('of other lobbies, of unknown types or without data do no harm', () => {
    const { core, hear, event } = invited()
    expect(hear(T0, event('match.started', { players: [ann, bob] }, 'ZZZZZ'), event('lobby.painted'), event('lobby.player_joined'), event('match.finished', { reason: 'score' }), event('match.started', { players: [null] }))).toBeInstanceOf(Array)
    expect(core.cursor()).toBe('5')
  })
})
