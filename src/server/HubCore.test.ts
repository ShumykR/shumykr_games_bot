import { describe, expect, it } from 'vitest'
import { seededRng } from '../engine/testRng'
import { HubCore, INVITE_MS, type Call, type RoomReport } from './HubCore'
import { People } from './People'
import { memory } from './testStore'

const T0 = 1_000_000
const ANN = 5_000_000_001
const BOB = 5_000_000_002
const EVE = 5_000_000_003
const ORIGIN = 'https://game'

/** The hub with the players it knows. */
function make() {
  const store = memory()
  const people = new People(store, seededRng(1))
  const hub = new HubCore(store, people)
  return Object.assign(hub, { friends: (id: number) => people.friends(id), seen: (id: number, canWrite?: boolean) => people.seen(id, canWrite), known: people })
}

const who = (id: number | null, nick: string, online = true) => ({ id, nick, avatar: 1, online })
const ann = who(ANN, 'Анна')
const bob = who(BOB, 'Богдан')
const room = (over: Partial<RoomReport> = {}): RoomReport => ({ code: 'AAAAAA', mapId: 'ukraine', status: 'over', players: [ann, bob], winner: 0, ...over })

/** Ann and Bob have played, and both let the bot write. */
function friends() {
  const hub = make()
  hub.setOrigin(ORIGIN)
  hub.seen(ANN, true)
  hub.seen(BOB, true)
  hub.report(room(), T0)
  return hub
}
const refOf = (hub: ReturnType<typeof make>, me: number) => hub.friends(me)[0].ref
/** Ann invites Bob into BBBBBB, and Telegram delivers it as message 77. */
function invited() {
  const hub = friends()
  const { calls } = hub.invite(ANN, BOB, 'BBBBBB', 'usa', T0)
  hub.delivered('BBBBBB', 77)
  return { hub, message: calls.at(-1)! }
}
const waiting = (over: Partial<RoomReport> = {}) => room({ code: 'BBBBBB', mapId: 'usa', status: 'waiting', players: [ann, null], winner: null, ...over })
const buttons = (call: Call) => ((call.body.reply_markup as any)?.inline_keyboard ?? []).flat()
const text = (call: Call) => call.body.text as string

describe('friends', () => {
  it('are those who finished a match together', () => {
    const hub = make()
    hub.report(room({ status: 'playing', winner: null }), T0)
    expect(hub.friends(ANN)).toEqual([])
    hub.report(room(), T0)
    expect(hub.friends(ANN)).toMatchObject([{ nick: 'Богдан', avatar: 1, reachable: false }])
    expect(hub.friends(BOB)).toMatchObject([{ nick: 'Анна' }])
    expect(JSON.stringify(hub.friends(ANN))).not.toContain(String(BOB))
  })

  it('are not made of one account on two devices, or of a player without Telegram', () => {
    const hub = make()
    hub.report(room({ players: [ann, who(ANN, 'Анна 2')] }), T0)
    hub.report(room({ players: [ann, who(null, 'Гість')] }), T0)
    expect(hub.friends(ANN)).toEqual([])
  })

  it('come latest first', () => {
    const hub = friends()
    hub.report(room({ code: 'CCCCCC', players: [who(EVE, 'Єва'), ann] }), T0 + 5)
    expect(hub.friends(ANN).map((f) => f.nick)).toEqual(['Єва', 'Богдан'])
  })
})

describe('inviting', () => {
  it('is only for friends', () => {
    const hub = friends()
    const bobRef = refOf(hub, ANN)
    expect(hub.prepare(EVE, bobRef, T0)).toBeNull()
    expect(hub.prepare(ANN, 'nonsense', T0)).toBeNull()
    expect(hub.prepare(ANN, bobRef, T0)).toMatchObject({ to: BOB, nick: 'Богдан', mapId: 'ukraine' })
  })

  it('a friend from another game has no map yet, and keeps the one they get', () => {
    const hub = make()
    hub.known.befriend(ANN, BOB, T0)
    expect(hub.prepare(ANN, refOf(hub, ANN), T0)).toMatchObject({ to: BOB, mapId: undefined })
    hub.report(room({ mapId: 'usa' }), T0 + 1)
    hub.known.befriend(ANN, BOB, T0 + 2)
    expect(hub.prepare(ANN, refOf(hub, ANN), T0)!.mapId).toBe('usa')
  })

  it('writes to the friend, with one tap to enter and no Telegram id', () => {
    const { message } = invited()
    expect(message).toMatchObject({ method: 'sendMessage', body: { chat_id: BOB } })
    expect(text(message)).toContain('Анна')
    expect(buttons(message)[0].web_app.url).toBe('https://game/r/BBBBBB')
    expect(buttons(message)[1].callback_data).toBe('no:BBBBBB')
    expect(text(message) + JSON.stringify(message.body.reply_markup)).not.toContain(String(ANN))
  })

  it('a double tap finds the same invitation, a later one replaces it', () => {
    const { hub } = invited()
    const ref = refOf(hub, ANN)
    expect(hub.prepare(ANN, ref, T0 + 5000)!.pending).toBe('BBBBBB')
    expect(hub.prepare(ANN, ref, T0 + 61_000)!.pending).toBeUndefined()
    const { calls } = hub.invite(ANN, BOB, 'CCCCCC', 'usa', T0 + 61_000)
    expect(calls.map((c) => c.method)).toEqual(['editMessageText', 'sendMessage'])
    expect(calls[0].body).toMatchObject({ chat_id: BOB, message_id: 77 })
    expect(buttons(calls[0])).toEqual([])
  })

  it('calling another friend into the same room withdraws the first call', () => {
    const { hub } = invited()
    hub.report(room({ code: 'CCCCCC', players: [ann, who(EVE, 'Єва')] }), T0)
    const { calls } = hub.invite(ANN, EVE, 'BBBBBB', 'usa', T0 + 5)
    expect(calls).toMatchObject([{ method: 'editMessageText', body: { chat_id: BOB, message_id: 77 } }])
    expect(hub.decline(BOB, 'BBBBBB')).toBeNull()
  })

  it('a friend the bot cannot write to is not written to', () => {
    const { hub } = invited()
    hub.delivered('BBBBBB', null, true)
    expect(hub.friends(ANN)[0].reachable).toBe(false)
    expect(hub.invite(ANN, BOB, 'CCCCCC', 'usa', T0 + 61_000)).toMatchObject({ sent: false })
    hub.seen(BOB, true)
    expect(hub.friends(ANN)[0].reachable).toBe(true)
  })

  it('a block is silent and can be undone', () => {
    const { hub } = invited()
    const annRef = refOf(hub, BOB)
    expect(buttons(hub.block(BOB, annRef, true, 77)!)[0].callback_data).toBe(`ub:${annRef}`)
    expect(hub.friends(ANN)[0].reachable).toBe(true)
    const quiet = hub.invite(ANN, BOB, 'CCCCCC', 'usa', T0 + 61_000)
    expect(quiet.sent).toBe(true)
    expect(quiet.calls.filter((c) => c.method === 'sendMessage')).toEqual([])
    hub.block(BOB, annRef, false, 77)
    expect(hub.invite(ANN, BOB, 'DDDDDD', 'usa', T0 + 200_000).calls.at(-1)!.method).toBe('sendMessage')
    expect(hub.block(BOB, 'nonsense', true, 77)).toBeNull()
  })
})

describe('an invitation', () => {
  it('follows the match in one message, each state written once', () => {
    const { hub } = invited()
    expect(hub.report(waiting(), T0 + 1)).toEqual([])
    const playing = hub.report(waiting({ status: 'playing', players: [ann, bob] }), T0 + 2)
    expect(playing).toHaveLength(1)
    expect(playing[0]).toMatchObject({ method: 'editMessageText', body: { chat_id: BOB, message_id: 77 } })
    expect(hub.report(waiting({ status: 'playing', players: [ann, bob] }), T0 + 3)).toEqual([])
    const over = hub.report(waiting({ status: 'over', players: [ann, bob], winner: 1 }), T0 + 4)
    expect(text(over[0])).toContain('Богдан')
    expect(buttons(over[0])).toEqual([])
    expect(text(hub.report(waiting({ status: 'over', players: [ann, bob], winner: 'draw' }), T0 + 5)[0])).toContain('нічия')
    // A rematch in the same room.
    expect(hub.report(waiting({ status: 'playing', players: [ann, bob] }), T0 + 6)).toHaveLength(1)
  })

  it('catches up if the friend was faster than the answer of Telegram', () => {
    const hub = friends()
    hub.invite(ANN, BOB, 'BBBBBB', 'usa', T0)
    expect(hub.report(waiting({ status: 'playing', players: [ann, bob] }), T0 + 1)).toEqual([])
    expect(hub.delivered('BBBBBB', 77)).toHaveLength(1)
  })

  it('can be declined by the friend only, and only while it is open', () => {
    const { hub } = invited()
    expect(hub.decline(EVE, 'BBBBBB')).toBeNull()
    const answer = hub.decline(BOB, 'BBBBBB')!
    expect(answer).toMatchObject({ from: ANN, nick: 'Богдан' })
    expect(buttons(answer.calls[0])[0].callback_data).toBe(`bl:${refOf(hub, BOB)}`)
    expect(hub.decline(BOB, 'BBBBBB')).toBeNull()
    expect(hub.prepare(ANN, refOf(hub, ANN), T0 + 1)!.pending).toBeUndefined()
  })

  it('ends when the inviter gives the seat up, not when they are merely away', () => {
    const { hub } = invited()
    // The room exists before the inviter has sat down.
    expect(hub.report(waiting({ players: [null, null] }), T0)).toEqual([])
    hub.report(waiting(), T0 + 1)
    expect(hub.report(waiting({ players: [who(ANN, 'Анна', false), null] }), T0 + 2)).toEqual([])
    const ended = hub.report(waiting({ players: [null, null] }), T0 + 3)
    expect(ended).toHaveLength(1)
    expect(buttons(ended[0])).toEqual([])
  })

  it('ends if somebody else took the seat', () => {
    const { hub } = invited()
    const calls = hub.report(waiting({ status: 'playing', players: [ann, who(EVE, 'Єва')] }), T0 + 1)
    expect(calls).toHaveLength(1)
    expect(buttons(calls[0])).toEqual([])
    expect(text(calls[0])).not.toContain('Єва')
  })

  it('goes out after an hour, and is forgotten', () => {
    const { hub } = invited()
    expect(hub.nextAlarm()).toBe(T0 + INVITE_MS)
    expect(hub.alarm(T0 + INVITE_MS - 1)).toEqual([])
    expect(hub.alarm(T0 + INVITE_MS)).toHaveLength(1)
    expect(hub.decline(BOB, 'BBBBBB')).toBeNull()
    hub.alarm(T0 + 100 * INVITE_MS)
    expect(hub.nextAlarm()).toBeNull()
  })
})

describe('a player who is away', () => {
  const start = (online: boolean) => waiting({ code: 'EEEEEE', status: 'playing', players: [who(ANN, 'Анна', online), who(null, 'Гість')] })

  it('hears from the bot, once, that the match has begun', () => {
    const hub = friends()
    const calls = hub.report(start(false), T0)
    expect(calls).toMatchObject([{ method: 'sendMessage', body: { chat_id: ANN } }])
    expect(buttons(calls[0])[0].web_app.url).toBe('https://game/r/EEEEEE')
    expect(hub.report(start(false), T0 + 1)).toEqual([])
  })

  it('is left alone if present, or if the bot may not write', () => {
    expect(friends().report(start(true), T0)).toEqual([])
    const hub = friends()
    hub.seen(ANN, false)
    expect(hub.report(start(false), T0)).toEqual([])
  })
})
