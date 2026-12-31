import { describe, expect, it } from 'vitest'
import { seededRng } from '../engine/testRng'
import { APPRENTICE, isFirst, SHIFT_S } from '../kitchen/party'
import type { Done } from '../kitchen/stove'
import type { KitchenClientMsg, KitchenSnapshot } from '../shared/kitchenProtocol'
import { parseKitchenMsg } from '../shared/kitchenValidate'
import { BRIEF_MS, KitchenRoomCore, NOTE_MS, REPLAY_MS, TAKEOVER_MS, type KitchenOut } from './KitchenRoomCore'
import { EXPIRY_MS, GRACE_MS } from './party'

const token = (i: number) => `token-secret-${i}`

/** A room with its own clock, and what each phone has heard last. */
function table(players: number, version: number | undefined = 2) {
  const rng = seededRng(3)
  const core = KitchenRoomCore.create('ABC234', 1_000_000)
  const t = {
    core, now: 1_000_000, rooms: [] as KitchenSnapshot[], sent: [] as string[], errors: [] as string[],
    hear(out: KitchenOut[]) {
      for (const { to, msg } of out) {
        if (msg.t === 'error') t.errors.push(msg.code)
        else {
          t.rooms[to] = msg.room
          t.sent.push(JSON.stringify({ to, room: msg.room }))
        }
      }
    },
    join: (i: number) => t.hear(core.join(token(i), { nick: `К${i}`, avatar: i }, t.now, 7000 + i, version).out),
    say: (i: number, msg: KitchenClientMsg) => t.hear(core.handle(i, msg, t.now, rng)),
    pass(ms: number) {
      t.now += ms
      if (t.now >= core.nextAlarm()) t.hear(core.alarm(t.now, rng).out)
    },
    get phase() {
      return core.toJSON().phase
    },
    all(msg: (i: number) => KitchenClientMsg) {
      for (let i = 0; i < players; i++) t.say(i, msg(i))
    },
  }
  for (let i = 0; i < players; i++) t.join(i)
  return t
}
const some: Done[] = [{ k: 'put', food: 'onion', to: 'pan', at: 2 }]
const toShow = (t: ReturnType<typeof table>) => {
  while (t.phase !== 'show') {
    const { n } = t.core.toJSON()
    if (t.phase === 'brief') t.all(() => ({ t: 'ready', n }))
    else if (t.phase === 'shift') t.all(() => ({ t: 'acts', n, acts: some, seconds: 9 }))
    else t.all((i) => ({ t: 'note', n, note: ['ask'], guess: t.rooms[i].work!.options?.[0] }))
  }
}

describe('the room of the kitchen', () => {
  it('starts only for the host, with a friend, and takes nobody in on the way', () => {
    const one = table(1)
    one.say(0, { t: 'start' })
    expect([one.phase, one.errors]).toEqual(['lobby', ['alone']])
    const t = table(3)
    t.say(1, { t: 'start' })
    expect(t.phase).toBe('lobby')
    t.say(0, { t: 'start' })
    expect(t.phase).toBe('brief')
    expect(t.core.join(token(9), { nick: 'Пізній', avatar: 1 }, t.now, null, 2)).toMatchObject({ seat: null, error: 'started' })
    const full = table(8)
    expect(full.core.join(token(9), { nick: 'Зайвий', avatar: 1 }, full.now)).toMatchObject({ seat: null, error: 'full' })
  })

  it('goes on once all are ready, and by the clock if they are not', () => {
    const t = table(3)
    t.say(0, { t: 'start' })
    t.say(0, { t: 'ready', n: 0 })
    expect(t.phase).toBe('brief')
    expect(t.rooms[1].players.map((p) => p.ready)).toEqual([true, false, false])
    t.pass(BRIEF_MS.first)
    expect(t.phase).toBe('brief')
    t.pass(GRACE_MS)
    expect([t.phase, t.rooms[2].left]).toEqual(['shift', 15_000])
    t.all(() => ({ t: 'acts', n: 0, acts: some, seconds: 7 }))
    expect(t.phase).toBe('note')
    t.pass(NOTE_MS + GRACE_MS)
    expect([t.phase, t.core.toJSON().n]).toEqual(['brief', 1])
    expect(t.core.toJSON().party!.done.map((d) => d[0].seconds)).toEqual([7, 7, 7])
  })

  it('gives the next cook the kitchen and the note, and neither the order nor the name of the dish', () => {
    const t = table(4)
    t.say(0, { t: 'start' })
    const { orders } = t.core.toJSON().party!
    expect(t.rooms.map((r) => r.work!.order)).toEqual(orders)
    // Each hears of their own order alone.
    t.sent.forEach((s) => {
      const { to, room } = JSON.parse(s) as { to: number; room: KitchenSnapshot }
      if (room.phase === 'brief') for (const other of orders) if (other !== orders[to]) expect(s).not.toContain(`"${other}"`)
    })
    t.sent.length = 0
    toShow(t)
    for (const s of t.sent) {
      const { room } = JSON.parse(s) as { room: KitchenSnapshot }
      if (room.phase === 'lobby' || room.phase === 'show') continue
      expect(room.bill ?? room.show).toBeUndefined()
      expect(s).not.toMatch(/"guess"|"shifts":\[/)
      if (room.n > 0) expect(room.work!.order).toBeNull()
      // The right one is among the six, and nothing marks it.
      if (room.phase === 'note' && room.n > 0) expect(room.work!.options).toHaveLength(6)
    }
    const lid = t.rooms[2].show!
    expect([lid.step, lid.order, lid.shifts]).toEqual(['lid', undefined, undefined])
  })

  it('keeps what was sent on the way for one who comes back, and cooks for one who does not', () => {
    const t = table(3)
    t.say(0, { t: 'start' })
    t.all(() => ({ t: 'ready', n: 0 }))
    t.say(1, { t: 'acts', n: 0, acts: some })
    t.hear(t.core.disconnect(1, t.now))
    t.join(1)
    expect(t.rooms[1].work!.acts).toEqual(some)
    t.hear(t.core.disconnect(1, t.now))
    t.hear(t.core.disconnect(2, t.now))
    t.say(0, { t: 'acts', n: 0, acts: some, seconds: 15 })
    // Nobody waits for those who are gone.
    expect(t.phase).toBe('note')
    const done = t.core.toJSON().party!.done.map((d) => d[0])
    expect([done[1].acts, done[1].auto, done[2].auto]).toEqual([some, undefined, true])
    expect(done[2].acts.length).toBeGreaterThan(0)
  })

  it('ends a step soon if the one it waited for has gone', () => {
    const t = table(2)
    t.say(0, { t: 'start' })
    t.say(0, { t: 'ready', n: 0 })
    t.hear(t.core.disconnect(1, t.now))
    t.pass(GRACE_MS)
    expect(t.phase).toBe('shift')
  })

  it('comes to its end though everybody has gone', () => {
    const t = table(3)
    t.say(0, { t: 'start' })
    for (let i = 0; i < 3; i++) t.hear(t.core.disconnect(i, t.now))
    for (let i = 0; i < 12 && t.phase !== 'show'; i++) t.pass(SHIFT_S * 1000 + GRACE_MS)
    expect(t.phase).toBe('show')
    expect(t.core.toJSON().party!.done.every((d) => d.every((s) => s.auto))).toBe(true)
    t.now += EXPIRY_MS
    expect(t.core.expired(t.now)).toBe(true)
  })

  it('lays nothing late into the next step', () => {
    const t = table(3)
    t.say(0, { t: 'start' })
    t.all(() => ({ t: 'ready', n: 0 }))
    t.pass(15_000 + GRACE_MS)
    t.say(0, { t: 'acts', n: 0, acts: some, seconds: 15 })
    t.say(0, { t: 'note', n: 1, note: ['good'] })
    expect(t.core.toJSON().party!.done[0][0].acts).toEqual([])
    expect(t.core.toJSON().pending[0]).toBeNull()
  })

  it('of two has an apprentice between them, if they want', () => {
    for (const apprentice of [true, false]) {
      const t = table(2)
      t.say(1, { t: 'set', apprentice: !apprentice })
      t.say(0, { t: 'set', apprentice })
      t.say(0, { t: 'start' })
      toShow(t)
      const { party } = t.core.toJSON()
      expect(party!.done.map((d) => d.length)).toEqual(Array(4).fill(apprentice ? 3 : 2))
      expect(party!.done[0].some((s) => s.cook === APPRENTICE)).toBe(apprentice)
      expect([isFirst(party!, 2), isFirst(party!, 3)]).toEqual([true, false])
    }
  })

  it('shows the dishes together: the host turns, others only if the host is silent', () => {
    const t = table(3)
    t.say(0, { t: 'start' })
    toShow(t)
    t.say(1, { t: 'next', dish: 0, from: 'lid' })
    expect(t.rooms[1].show!.step).toBe('lid')
    t.now += TAKEOVER_MS
    t.say(1, { t: 'next', dish: 0, from: 'lid' })
    expect(t.rooms[2].show).toMatchObject({ step: 'verdict', order: t.core.toJSON().party!.orders[0] })
    expect(t.rooms[2].show!.shifts).toHaveLength(3)
    // A second tap on the same button does nothing.
    t.say(0, { t: 'next', dish: 0, from: 'lid' })
    expect(t.rooms[0].show!.dish).toBe(0)
    t.say(0, { t: 'next', dish: 0, from: 'verdict', replay: true })
    expect(t.rooms[2].show!.step).toBe('replay')
    t.now += TAKEOVER_MS
    t.say(2, { t: 'next', dish: 0, from: 'replay' })
    expect(t.rooms[2].show!.step).toBe('replay')
    t.now += REPLAY_MS - TAKEOVER_MS
    t.say(2, { t: 'next', dish: 0, from: 'replay' })
    expect(t.rooms[2].show).toMatchObject({ dish: 1, step: 'lid' })
    for (const dish of [1, 2]) for (const from of ['lid', 'verdict'] as const) t.say(0, { t: 'next', dish, from })
    expect(t.phase).toBe('end')
    expect(t.rooms[1].bill).toHaveLength(3)
    expect(t.rooms[1].medals).toHaveLength(3)
    expect(t.rooms[1].best).toBeCloseTo(t.rooms[1].bill!.reduce((s, b) => s + b.stars, 0) / 15)
    t.say(1, { t: 'again' })
    expect([t.phase, t.rooms[0].best === undefined]).toEqual(['lobby', false])
  })

  it('plays the old menu if an app is old, and lets no old app into a party with the full one', () => {
    const t = table(3)
    t.hear(t.core.join(token(1), { nick: 'К1', avatar: 1 }, t.now).out)
    expect(t.rooms[0].players.map((p) => !!p.old)).toEqual([false, true, false])
    t.say(0, { t: 'start' })
    expect([t.core.toJSON().party!.full, t.rooms[1].full]).toEqual([undefined, undefined])
    expect(t.core.join(token(1), { nick: 'К1', avatar: 1 }, t.now).seat).toBe(1)
    const full = table(3)
    full.say(0, { t: 'start' })
    expect(full.rooms[0].full).toBe(true)
    expect(full.core.join(token(1), { nick: 'К1', avatar: 1 }, full.now)).toMatchObject({ seat: null, error: 'started' })
  })

  it('is the same after it has slept', () => {
    const t = table(3)
    t.say(0, { t: 'start' })
    t.all(() => ({ t: 'ready', n: 0 }))
    const woken = KitchenRoomCore.fromJSON(JSON.parse(JSON.stringify(t.core)))
    expect(woken.nextAlarm()).toBe(t.core.nextAlarm())
    expect(woken.toJSON()).toEqual(t.core.toJSON())
  })
})

describe('what a phone may send', () => {
  const parse = (msg: unknown) => parseKitchenMsg(JSON.stringify(msg))
  it('takes acts as they are, without anything else in them', () => {
    expect(parse({ t: 'acts', n: 1, acts: [{ k: 'put', food: 'beet', to: 'board', at: 1.23456, x: 1 }, { k: 'cut', to: 'pot', at: 2 }], seconds: 9 })).toEqual({ t: 'acts', n: 1, acts: [{ k: 'put', food: 'beet', to: 'board', at: 1.235 }, { k: 'cut', at: 2 }], seconds: 9 })
  })
  it('refuses what the rules do not know', () => {
    const acts = (a: unknown) => parse({ t: 'acts', n: 0, acts: [a] })
    for (const bad of [null, 5, { k: 'put', food: 'gold', to: 'pot', at: 1 }, { k: 'salt', to: 'board', at: 1 }, { k: 'fire', to: 'pan', at: -1 }, { k: 'fire', to: 'pan', at: 99 }, { k: 'fire', to: 'pan' }, { k: 'cover', at: 'x' }, { k: 'toString', to: 'pan', at: 1 }]) expect(acts(bad)).toBeNull()
    expect(parse({ t: 'acts', n: 0, acts: Array(141).fill({ k: 'cut', at: 1 }) })).toBeNull()
    expect(parse({ t: 'acts', n: 0, acts: [], seconds: 36 })).toBeNull()
    expect(parse({ t: 'note', n: 0, note: ['pot', 'pan', 'salt', 'sugar'] })).toBeNull()
    expect(parse({ t: 'note', n: 0, note: ['beet', 'pot'], guess: 'soup' })).toEqual({ t: 'note', n: 0, note: ['pot'] })
    expect(parse({ t: 'next', dish: 0, from: 'end' })).toBeNull()
  })
  it('has room in one message for the busiest shift', () => {
    const acts = Array(140).fill({ k: 'put', food: 'cabbage', to: 'board', at: 34.567 })
    expect(parse({ t: 'acts', n: 3, acts, seconds: 34.567 })).not.toBeNull()
  })
})
