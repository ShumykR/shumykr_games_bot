import { describe, expect, it } from 'vitest'
import { seededRng } from '../engine/testRng'
import { INVITE_MS, REPEAT_MS, type Call } from './HubCore'
import { People } from './People'
import type { PartyReport } from './party'
import { PARTY_GAMES, PartyInvites } from './PartyInvites'
import { memory } from './testStore'

const T0 = 1_000_000
const ANN = 5_000_000_001
const BOB = 5_000_000_002
const EVE = 5_000_000_003

const who = (id: number, nick: string) => ({ id, nick, avatar: 1 })
const room = (over: Partial<PartyReport> = {}): PartyReport => ({ code: 'ABC234', status: 'waiting', full: false, players: [who(ANN, 'Анна')], ...over })

/** Ann knows Bob and Eve, and everyone lets the bot write. */
function hub() {
  const store = memory()
  const people = new People(store, seededRng(1))
  for (const id of [ANN, BOB, EVE]) people.seen(id, true)
  people.save(ANN, { ...people.player(ANN), nick: 'Анна' })
  people.save(BOB, { ...people.player(BOB), nick: 'Богдан' })
  people.befriend(ANN, BOB, T0)
  people.befriend(ANN, EVE, T0)
  const invites = new PartyInvites(store, people, PARTY_GAMES.phone)
  invites.setOrigin('https://game')
  return { invites, people, store }
}
/** Invites, and Telegram delivers it as `message`. */
function call(invites: PartyInvites, to: number, message: number, code = 'ABC234', now = T0) {
  const made = invites.invite(ANN, to, code, now)
  invites.delivered(code, to, message, false)
  return made
}
const buttons = (c: Call) => ((c.body.reply_markup as any)?.inline_keyboard ?? []).flat()

describe('invitations to the broken phone', () => {
  it('call several friends into one room', () => {
    const { invites } = hub()
    const first = call(invites, BOB, 1)
    const second = call(invites, EVE, 2)
    expect(first.sent).toBe(true)
    expect(second.calls.map((c) => c.method)).toEqual(['sendMessage'])
    const message = first.calls[0]
    expect(message.body.text).toBe('📞 Анна кличе в Зламаний телефон')
    expect(buttons(message)[0].web_app.url).toBe('https://game/phone/r/ABC234')
    expect(buttons(message)[1].callback_data).toBe('pn:ABC234')
    expect(invites.decline(BOB, 'ABC234')).not.toBeNull()
    expect(invites.decline(EVE, 'ABC234')).not.toBeNull()
  })

  it('replace the earlier one to the same friend', () => {
    const { invites } = hub()
    call(invites, BOB, 1)
    const { calls } = invites.invite(ANN, BOB, 'DEF567', T0 + 5)
    expect(calls.map((c) => c.method)).toEqual(['editMessageText', 'sendMessage'])
    expect(invites.decline(BOB, 'ABC234')).toBeNull()
    expect(invites.withdraw(ANN, EVE)).toEqual([])
  })

  it('write once for a second tap', () => {
    const { invites } = hub()
    call(invites, BOB, 1)
    expect(invites.invite(ANN, BOB, 'ABC234', T0 + REPEAT_MS - 1)).toEqual({ calls: [], sent: true })
    // Later the friend is called anew, and the old message loses its buttons.
    expect(invites.invite(ANN, BOB, 'ABC234', T0 + REPEAT_MS).calls.map((c) => c.method)).toEqual(['editMessageText', 'sendMessage'])
  })

  it('try again at once if Telegram did not take the message', () => {
    const { invites } = hub()
    invites.invite(ANN, BOB, 'ABC234', T0)
    invites.delivered('ABC234', BOB, null, false)
    expect(invites.invite(ANN, BOB, 'ABC234', T0 + 1).calls.map((c) => c.method)).toEqual(['sendMessage'])
  })

  it('keep one message when two people call the same friend into one room', () => {
    const { invites } = hub()
    call(invites, BOB, 1)
    expect(invites.invite(EVE, BOB, 'ABC234', T0 + 1)).toEqual({ calls: [], sent: true })
    // The one message stays the one that can be closed.
    expect(invites.report(room({ status: 'playing' }), T0 + 2).map((c) => c.body.message_id)).toEqual([1])
  })

  it('let another call a friend whom the first could not reach', () => {
    const { invites, people } = hub()
    people.save(BOB, { ...people.player(BOB), blocked: [ANN] })
    invites.invite(ANN, BOB, 'ABC234', T0)
    expect(invites.invite(EVE, BOB, 'ABC234', T0 + 1).calls.map((c) => c.method)).toEqual(['sendMessage'])
  })

  it('are silent about a block, and say when the bot cannot write', () => {
    const { invites, people } = hub()
    people.save(BOB, { ...people.player(BOB), blocked: [ANN] })
    expect(invites.invite(ANN, BOB, 'ABC234', T0)).toEqual({ calls: [], sent: true })
    people.seen(EVE, false)
    expect(invites.invite(ANN, EVE, 'ABC234', T0)).toEqual({ calls: [], sent: false })
  })

  it('can be declined once, by the one invited', () => {
    const { invites, people } = hub()
    call(invites, BOB, 1)
    expect(invites.decline(EVE, 'ABC234')).toBeNull()
    const answer = invites.decline(BOB, 'ABC234')!
    expect(answer.nick).toBe('Богдан')
    expect(answer.calls[0].body).toMatchObject({ chat_id: BOB, message_id: 1 })
    expect(buttons(answer.calls[0])[0].callback_data).toBe(`bl:${people.player(ANN).ref}`)
    expect(invites.decline(BOB, 'ABC234')).toBeNull()
  })

  it('end when the match starts or the room fills', () => {
    for (const over of [{ status: 'playing' as const }, { full: true }]) {
      const { invites } = hub()
      call(invites, BOB, 1)
      call(invites, EVE, 2)
      const calls = invites.report(room({ ...over, players: [who(ANN, 'Анна'), who(BOB, 'Богдан')] }), T0 + 1)
      expect(calls.map((c) => [c.body.chat_id, buttons(c)])).toEqual([[BOB, []], [EVE, []]])
      expect(invites.decline(EVE, 'ABC234')).toBeNull()
    }
  })

  it('make friends of everyone who finished a match', () => {
    const { invites, people } = hub()
    const players = [who(BOB, 'Богдан'), who(EVE, 'Єва'), who(EVE, 'Єва 2')]
    invites.report(room({ status: 'playing', players }), T0)
    expect(people.friends(BOB).map((f) => f.nick)).toEqual(['Анна'])
    invites.report(room({ status: 'over', players }), T0 + 1)
    expect(people.friends(BOB).map((f) => f.nick)).toEqual(['Єва 2', 'Анна'])
    expect(people.friends(EVE).map((f) => f.nick)).toEqual(['Богдан', 'Анна'])
  })

  it('go out after an hour and are forgotten, with no Telegram id in sight', () => {
    const { invites } = hub()
    const { calls } = call(invites, BOB, 1)
    expect(JSON.stringify(calls[0].body.reply_markup) + calls[0].body.text).not.toMatch(/500000000/)
    expect(invites.nextExpiry()).toBe(T0 + INVITE_MS)
    expect(invites.expire(T0 + INVITE_MS - 1)).toEqual([])
    expect(invites.expire(T0 + INVITE_MS)).toHaveLength(1)
    expect(invites.nextExpiry()).toBeNull()
  })

  it('of two games live apart in one hub, each with its own button and address', () => {
    const { invites, people, store } = hub()
    const subs = new PartyInvites(store, people, PARTY_GAMES.sub)
    call(invites, BOB, 1)
    const { calls } = call(subs, BOB, 2)
    expect(calls[0].body.text).toBe('⚓ Анна кличе в Тихий хід')
    expect(buttons(calls[0])[0].web_app.url).toBe('https://game/sub/r/ABC234')
    expect(buttons(calls[0])[1].callback_data).toBe('sn:ABC234')
    expect(subs.report(room({ status: 'playing' }), T0 + 1).map((c) => c.body.message_id)).toEqual([2])
    expect(invites.withdraw(ANN, BOB).map((c) => c.body.message_id)).toEqual([1])
  })

  it('keep the photo of a player for the friends, until the player prefers the drawing', () => {
    const { invites, people } = hub()
    const seen = (photo?: string) => {
      invites.report(room({ players: [{ id: BOB, nick: 'Богдан', avatar: 2, ...(photo ? { photo } : {}) }] }), T0)
      return people.friends(ANN).find((f) => f.nick === 'Богдан')
    }
    expect(seen('https://t.me/a')).toMatchObject({ photo: 'https://t.me/a' })
    expect(seen()).not.toHaveProperty('photo')
  })
})
