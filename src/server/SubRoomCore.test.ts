import { describe, expect, it } from 'vitest'
import { seededRng } from '../engine/testRng'
import type { SubClientMsg, SubServerMsg, SubSnapshot } from '../shared/subProtocol'
import { parseSubMsg } from '../shared/subValidate'
import { NO_ORDER, SHOW_MS, TURN_MS } from '../sub/rules'
import { cellAt } from '../sub/sea'
import type { Order } from '../sub/types'
import { AWAY_MS, EXPIRY_MS, GRACE_MS } from './party'
import { EMPTY_TURNS, FIRST_TURN_EXTRA_MS, PLACE_MS, SubRoomCore, type SubOut } from './SubRoomCore'

const T0 = 1_000_000
const HERE = cellAt(5, 7)
const THERE = cellAt(1, 8)
const course = (heading: 0 | 1 | 2 | 3, rest: Partial<Order> = {}): Order => ({ ...NO_ORDER, move: { t: 'course', heading }, ...rest })

/** Players sit down in turn, so the even ones are in the first boat. */
function table(count: number, rng = seededRng(1)) {
  const room = SubRoomCore.create('ABC234', T0)
  let now = T0
  let last: SubOut[] = []
  const hear = (out: SubOut[]) => (last = out)
  for (let i = 0; i < count; i++) hear(room.join(`token-${i}-secret`, { nick: `Г${i}`, avatar: i }, now, 700 + i).out)
  const send = (seat: number, msg: SubClientMsg) => hear(room.handle(seat, msg, now, rng))
  const pass = (ms: number) => ((now += ms), hear(room.alarm(now, rng).out))
  const to = (seat: number) => last.filter((o) => o.to === seat).map((o) => o.msg)
  const see = (seat: number): SubSnapshot => (room as any).snapshot(seat, now)
  const turn = () => see(0).view!.turn
  const put = (seat: number, order: Order = NO_ORDER, ready = true) => send(seat, { t: 'put', turn: turn(), order, ready })
  const begin = (a = HERE, b = THERE) => {
    send(0, { t: 'start' })
    send(see(0).players.findIndex((p) => p.side === 0 && p.post === 0), { t: 'place', cell: a })
    send(see(0).players.findIndex((p) => p.side === 1 && p.post === 0), { t: 'place', cell: b })
  }
  return { room, send, pass, to, see, put, begin, turn, all: () => last, drop: (seat: number) => hear(room.disconnect(seat, now)), back: (seat: number) => hear(room.join(`token-${seat}-secret`, { nick: `Г${seat}`, avatar: seat }, now).out), now: () => now }
}
const errors = (msgs: SubServerMsg[]) => msgs.flatMap((m) => (m.t === 'error' ? [m.code] : []))

describe('the lobby of the submarines', () => {
  it('fills the emptier boat, and lets players change boats and posts', () => {
    const t = table(5)
    expect(t.see(0).players.map((p) => [p.side, p.post])).toEqual([[0, 0], [1, 0], [0, 1], [1, 1], [0, 2]])
    t.send(4, { t: 'swap', with: 0 })
    expect(t.see(0).players.map((p) => p.post)).toEqual([2, 0, 1, 1, 0])
    t.send(4, { t: 'swap', with: 1 })
    t.send(4, { t: 'board', side: 1 })
    expect(t.see(0).players.map((p) => [p.side, p.post])).toEqual([[0, 1], [1, 0], [0, 0], [1, 1], [1, 2]])
    t.send(2, { t: 'leave' })
    expect(t.see(0).players.map((p) => [p.side, p.post])).toEqual([[0, 0], [1, 0], [1, 1], [1, 2]])
  })

  it('has eight places, four in a boat', () => {
    const t = table(8)
    expect(t.room.join('token-nine-x', { nick: 'Г9', avatar: 0 }, T0)).toMatchObject({ seat: null, error: 'full' })
    t.send(0, { t: 'board', side: 1 })
    expect(t.see(0).players[0].side).toBe(0)
  })

  it('starts only by the host, with somebody in both boats and crews that are close', () => {
    const t = table(1)
    t.send(0, { t: 'start' })
    expect(errors(t.to(0))).toEqual(['crews'])
    const u = table(4)
    u.send(1, { t: 'start' })
    expect(u.see(0).phase).toBe('lobby')
    u.send(1, { t: 'board', side: 0 })
    u.send(0, { t: 'start' })
    expect(errors(u.to(0))).toEqual(['crews'])
    u.send(1, { t: 'board', side: 1 })
    u.drop(3)
    u.pass(AWAY_MS)
    u.send(0, { t: 'start' })
    expect(u.see(0)).toMatchObject({ phase: 'place', players: [{}, {}, {}] })
    expect(u.room.join('token-late-x', { nick: 'Пізній', avatar: 0 }, u.now())).toMatchObject({ seat: null, error: 'started' })
  })
})

describe('a match of the submarines', () => {
  it('begins where the captains say, or anywhere when they do not', () => {
    const t = table(4)
    t.send(0, { t: 'start' })
    t.send(2, { t: 'place', cell: THERE }) // not the captain
    expect(t.see(0).start).toBeNull()
    t.send(0, { t: 'place', cell: HERE })
    expect([t.see(2).start, t.see(1).start]).toEqual([HERE, null])
    t.pass(PLACE_MS + GRACE_MS)
    expect(t.see(0)).toMatchObject({ phase: 'play', view: { turn: 1, me: { cell: HERE } }, deadline: t.now() + TURN_MS + FIRST_TURN_EXTRA_MS })
  })

  it('takes from everyone only what is in their hands', () => {
    const t = table(8)
    t.begin()
    const everything: Order = { move: { t: 'course', heading: 0 }, act: { t: 'sonar', axis: 'row' }, charge: 'silent', valve: 'sonar' }
    const parts = [0, 2, 4, 6].map((seat) => {
      const before = t.see(0).crew!.order
      t.put(seat, everything, false)
      const after = t.see(0).crew!.order
      return Object.keys(after).filter((k) => JSON.stringify((before as any)[k]) !== JSON.stringify((after as any)[k]))
    })
    expect(parts).toEqual([['move'], ['act'], ['valve'], ['charge']])
    // The torpedo waits: the sonar was made ready first. Taken back, it lets the torpedo through.
    const aim: Order = { ...everything, act: { t: 'torpedo', cell: cellAt(6, 7) } }
    t.put(6, aim, false)
    expect(t.see(0).crew!.order.act).toEqual({ t: 'sonar', axis: 'row' })
    t.put(2, NO_ORDER, false)
    t.put(6, aim, false)
    expect(t.see(0).crew!.order.act).toEqual({ t: 'torpedo', cell: cellAt(6, 7) })
    expect(t.see(1).crew!.order).toEqual(NO_ORDER)
  })

  it('plays the turn when everyone is ready, or when the time is up, and drops what comes late', () => {
    const t = table(4)
    t.begin()
    for (const seat of [0, 1, 2]) t.put(seat, course(0))
    expect(t.turn()).toBe(1)
    t.put(2, NO_ORDER, false)
    t.put(3)
    expect(t.turn()).toBe(1)
    t.put(2)
    expect(t.turn()).toBe(2)
    expect(t.see(0).view!.me.cell).toBe(cellAt(5, 6))
    expect(t.see(0).crew).toMatchObject({ order: NO_ORDER, ready: [], turn: 2 })
    t.send(0, { t: 'put', turn: 1, order: course(1), ready: true })
    expect(t.see(0).crew!.ready).toEqual([])
    t.put(0, course(1), false)
    t.pass(SHOW_MS + TURN_MS + GRACE_MS)
    expect(t.see(0).view).toMatchObject({ turn: 3, me: { cell: cellAt(6, 6) } })
  })

  it('shares pencil, marks and signals with the crew only', () => {
    const t = table(4)
    t.begin()
    t.send(0, { t: 'trace', turn: 1, at: [3, 3] })
    expect(t.all()).toEqual([])
    t.send(2, { t: 'trace', turn: 1, at: [3, 5] })
    t.send(0, { t: 'mark', turn: 1, cell: HERE })
    expect(t.all().map((o) => o.to)).toEqual([0, 2])
    expect(t.see(2).crew).toMatchObject({ trace: [3, 5], marks: [{ by: 0, cell: HERE }] })
    t.send(2, { t: 'signal', signal: 'there', heading: 1 })
    expect(t.all()).toEqual([0, 2].map((to) => ({ to, msg: { t: 'signal', by: 2, signal: 'there', heading: 1 } })))
    for (const seat of [0, 1, 2, 3]) t.put(seat, course(0))
    // The pencil goes on with the enemy's course; the marks were about the turn before.
    expect(t.see(2).crew).toMatchObject({ trace: [3, 4], marks: [] })
  })

  it('never says where the enemy is before the end', () => {
    // Two matches that differ only in the place of the enemy, out of reach and with the same courses.
    const [a, b] = [cellAt(7, 6), cellAt(8, 6)].map((place) => {
      const t = table(4)
      const heard: SubServerMsg[] = []
      const note = () => heard.push(...t.to(0), ...t.to(2))
      t.begin(cellAt(2, 6), place)
      note()
      for (const heading of [2, 2, 1, 0] as const) {
        t.send(3, { t: 'trace', turn: t.turn(), at: [4, 4] }), note()
        t.send(1, { t: 'mark', turn: t.turn(), cell: place }), note()
        t.send(1, { t: 'signal', signal: 'fire' }), note()
        t.put(1, course(heading, { charge: 'sonar' })), note()
        t.put(3), note()
        t.put(0, course(heading)), note()
        t.put(2), note()
      }
      t.drop(1), note()
      t.back(1), note()
      expect(t.see(1).view!.me.heard).toEqual(t.see(0).view!.me.heard)
      return JSON.stringify(heard)
    })
    expect(a).toBe(b)
    expect(a).toContain('"heard"')
    expect(a).not.toMatch(/token|secret|"70\d"/)
    expect(a).not.toContain('"tgId"')
  })

  it('gives the instruments of whoever is gone to a mate from the next turn, and back again', () => {
    const t = table(4)
    t.begin()
    t.drop(0)
    t.put(2, course(1), false)
    expect(t.see(2).crew!.order.move).toBeNull()
    t.put(1, course(0))
    t.put(3)
    t.put(2) // Nobody waits for the one who has gone.
    expect(t.turn()).toBe(2)
    expect(t.see(2).crew!.duty.helm).toBe(2)
    t.back(0)
    expect(t.see(2).crew!.duty.helm).toBe(2)
    t.put(0, course(1))
    expect(t.see(0).crew!.ready).toEqual([])
    for (const seat of [1, 2, 3]) t.put(seat, course(0))
    expect(t.turn()).toBe(3)
    expect(t.see(0).crew!.duty.helm).toBe(0)
  })

  it('goes on at once when the last one not ready leaves', () => {
    const t = table(4)
    t.begin()
    for (const seat of [0, 1, 3]) t.put(seat)
    t.drop(2)
    expect(t.turn()).toBe(2)
    expect(t.all().filter((o) => o.msg.t === 'room' && o.msg.events)).toHaveLength(4)
  })

  it('waits the whole time for an empty boat, which gives up after three turns', () => {
    const t = table(2)
    t.begin()
    t.drop(1)
    for (let i = 1; i <= EMPTY_TURNS; i++) {
      expect(t.turn()).toBe(i)
      t.put(0, course(0))
      expect(t.turn()).toBe(i)
      t.pass(FIRST_TURN_EXTRA_MS + TURN_MS + GRACE_MS)
    }
    expect(t.see(0)).toMatchObject({ phase: 'over', view: { over: { winner: 0, abandoned: true } } })
    const u = table(2)
    u.begin()
    u.drop(1)
    u.pass(FIRST_TURN_EXTRA_MS + TURN_MS + GRACE_MS)
    u.back(1)
    u.pass(FIRST_TURN_EXTRA_MS + TURN_MS + GRACE_MS)
    u.drop(1)
    u.pass(FIRST_TURN_EXTRA_MS + TURN_MS + GRACE_MS)
    expect(u.see(0).phase).toBe('play')
  })

  it('shows both routes at the end, makes a report, and opens the lobby again', () => {
    const t = table(2)
    t.begin()
    ;(t.room.toJSON().state as any).boats[1].hull = 1
    ;(t.room.toJSON().state as any).boats[0].charge.torpedo = 3
    ;(t.room.toJSON().state as any).boats[1].cell = cellAt(7, 7)
    t.put(0, course(0, { act: { t: 'torpedo', cell: cellAt(7, 7) } }))
    expect(t.room.report().status).toBe('playing')
    t.put(1, course(0))
    expect(t.see(1)).toMatchObject({ phase: 'over', deadline: null, view: { over: { winner: 0 } } })
    expect(t.see(1).view!.reveal!.logs).toHaveLength(2)
    expect(t.room.report()).toMatchObject({ status: 'over', players: [{ id: 700 }, { id: 701 }] })
    t.send(1, { t: 'again' })
    expect(t.see(0)).toMatchObject({ phase: 'lobby', view: null, crew: null })
    t.pass(EXPIRY_MS)
    expect(t.room.expired(t.now())).toBe(true)
  })

  it('survives storage', () => {
    const t = table(2)
    t.begin()
    const again = SubRoomCore.fromJSON(JSON.parse(JSON.stringify(t.room.toJSON())))
    expect((again as any).snapshot(0, t.now())).toEqual(t.see(0))
    expect(again.nextAlarm()).toBe(t.room.nextAlarm())
  })
})

describe('messages of the submarines', () => {
  const read = (msg: object) => parseSubMsg(JSON.stringify(msg))
  it('come through clean', () => {
    const order = { move: { t: 'course', heading: 2, x: 1 }, act: { t: 'torpedo', cell: HERE }, charge: 'sonar', valve: null, more: 1 }
    expect(read({ t: 'put', turn: 3, order, ready: true, y: 1 })).toEqual({ t: 'put', turn: 3, ready: true, order: { move: { t: 'course', heading: 2 }, act: { t: 'torpedo', cell: HERE }, charge: 'sonar', valve: null } })
    expect(read({ t: 'signal', signal: 'there', heading: 0 })).toEqual({ t: 'signal', signal: 'there', heading: 0 })
    expect(read({ t: 'mark', turn: 1, cell: null })).toEqual({ t: 'mark', turn: 1, cell: null })
    expect(read({ t: 'trace', turn: 1, at: [0, 9] })).toEqual({ t: 'trace', turn: 1, at: [0, 9] })
  })

  it('are refused or cleaned when they make no sense', () => {
    for (const bad of [{ t: 'place', cell: 0 }, { t: 'place', cell: 1.5 }, { t: 'board', side: 2 }, { t: 'swap', with: 9 }, { t: 'trace', turn: 1, at: [12, 0] }, { t: 'signal', signal: 'there' }, { t: 'signal', signal: 'x' }, { t: 'put', turn: 1, order: null, ready: true }, { t: 'hello', token: 'x' }, { t: 'zzz' }]) expect(read(bad), JSON.stringify(bad)).toBeNull()
    expect(read({ t: 'put', turn: 1, order: { move: { t: 'course', heading: 7 }, act: { t: 'torpedo', cell: -1 }, charge: 'x', valve: 5 }, ready: false })).toMatchObject({ order: NO_ORDER })
  })
})
