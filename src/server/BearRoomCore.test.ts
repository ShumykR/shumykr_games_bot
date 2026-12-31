import { describe, expect, it } from 'vitest'
import { SWAP_S } from '../bear/parts'
import { DT } from '../bear/ride'
import { seededRng } from '../engine/testRng'
import type { BearClientMsg, BearServerMsg, BearSnapshot, OwnPull } from '../shared/bearProtocol'
import { parseBearMsg } from '../shared/bearValidate'
import { BearRoomCore, GONE_MS, NEWS_MS, REST_MS, SILENT_MS, TICK_MS, type BearOut } from './BearRoomCore'
import { AWAY_MS, EXPIRY_MS } from './party'

const T0 = 1_000_000
const PULL: OwnPull = { foot: 0.5, hand: 0, body: 0 }

function table(count: number) {
  let room = BearRoomCore.create('ABC234', T0)
  let now = T0
  let n = 0
  let last: BearOut[] = []
  const hear = (out: BearOut[]) => (last = out)
  const who = (i: number) => ({ nick: `Г${i}`, avatar: i })
  for (let i = 0; i < count; i++) hear(room.join(`token-${i}-secret`, who(i), now, 700 + i).out)
  const send = (seat: number, msg: BearClientMsg) => hear(room.handle(seat, msg, now, seededRng(5)))
  /** The clock of the server; `pullers` go on sending. */
  const pass = (ms: number, pullers: number[] = [], pull = PULL) => {
    const heard: BearServerMsg[] = []
    for (const end = now + ms; now < end; ) {
      now += TICK_MS
      for (const seat of pullers) room.hear(seat, { t: 'pull', n: ++n, pull }, now)
      heard.push(...room.run(now).out.filter((o) => o.to === 0).map((o) => o.msg))
    }
    return heard
  }
  return {
    get room() { return room }, send, pass, now: () => now, to: (seat: number) => last.filter((o) => o.to === seat).map((o) => o.msg),
    see: (seat: number) => (last.find((o) => o.to === seat && o.msg.t === 'room')?.msg as { room: BearSnapshot }).room,
    drop: (seat: number) => hear(room.disconnect(seat, now)), back: (seat: number) => hear(room.join(`token-${seat}-secret`, who(seat), now).out),
    restart: () => (room = BearRoomCore.fromJSON(JSON.parse(JSON.stringify(room.toJSON())))),
  }
}
const rides = (msgs: BearServerMsg[]) => msgs.flatMap((m) => (m.t === 'ride' ? [m] : []))

describe('the room of the bear', () => {
  it('has five places and shares the bear by the number of riders', () => {
    const t = table(5)
    expect(t.see(0).players.map((p) => p.parts)).toEqual([['leftFoot'], ['rightFoot'], ['leftHand'], ['rightHand'], ['body']])
    expect(t.room.join('token-six-x', { nick: 'Г6', avatar: 0 }, T0)).toMatchObject({ seat: null, error: 'full' })
    t.send(4, { t: 'leave' })
    t.send(3, { t: 'leave' })
    expect(t.see(2).players.map((p) => p.parts.length)).toEqual([2, 2, 1])
  })

  it('starts by the host, without those who have left', () => {
    const t = table(3)
    t.send(1, { t: 'start' })
    expect(t.to(0)).toEqual([])
    t.drop(2)
    t.pass(AWAY_MS)
    t.send(0, { t: 'start' })
    expect(t.see(0)).toMatchObject({ phase: 'ride', ride: { d: 2 }, players: [{ parts: ['leftFoot', 'leftHand'] }, { parts: ['rightFoot', 'rightHand'] }] })
    expect(t.room.join('token-late-x', { nick: 'П', avatar: 0 }, t.now())).toMatchObject({ error: 'started' })
  })

  it('counts the ride by the clock and tells it ten times a second', () => {
    const t = table(2)
    t.send(0, { t: 'start' })
    const news = rides(t.pass(3000, [0, 1]))
    expect(news.length).toBeGreaterThan((3000 / NEWS_MS) * 0.8)
    expect(news.length).toBeLessThan((3000 / NEWS_MS) * 1.2)
    const last = news.at(-1)!
    expect(last.ride.t).toBeGreaterThan(2.7)
    expect(last.ride.t).toBeLessThan(3 + DT)
    expect(last.ride.d).toBeGreaterThan(3)
    expect(last.pulls).toMatchObject({ leftFoot: 0.5, rightFoot: 0.5, leftHand: 0, body: 'auto' })
    expect(last.ack).toBeGreaterThan(0)
  })

  it('takes from a rider only what is theirs', () => {
    const t = table(5)
    t.send(0, { t: 'start' })
    const last = rides(t.pass(300, [0], { foot: 0.7, hand: 0.7, body: 0.7 })).at(-1)!
    expect(last.pulls).toEqual({ leftFoot: 0.7, rightFoot: null, leftHand: null, rightHand: null, body: null })
  })

  it('lets go of a silent part, and then moves it by itself until the rider is back', () => {
    const t = table(2)
    t.send(0, { t: 'start' })
    t.pass(500, [0, 1])
    expect(rides(t.pass(SILENT_MS + 200, [0])).at(-1)!.pulls.rightFoot).toBeNull()
    expect(rides(t.pass(GONE_MS, [0])).at(-1)!.pulls.rightFoot).toBe('auto')
    expect(rides(t.pass(200, [0, 1])).at(-1)!.pulls.rightFoot).toBe(0.5)
    t.drop(1)
    expect(rides(t.pass(200, [0])).at(-1)!.pulls.rightFoot).toBe('auto')
  })

  it('waits while nobody is there, and goes on from the same place', () => {
    const t = table(2)
    t.send(0, { t: 'start' })
    const { ride } = rides(t.pass(2000, [0, 1])).at(-1)!
    t.drop(0)
    t.drop(1)
    expect(t.room.running).toBe(false)
    expect(t.pass(20_000)).toEqual([])
    t.back(0)
    expect(t.room.running).toBe(true)
    expect(t.see(0).ride!.t).toBeLessThan(ride.t + 0.2)
    expect(rides(t.pass(200, [0]))[0].ride.t).toBeLessThan(ride.t + 0.4)
  })

  it('rests when nobody touches anything, though the phones still talk, and goes on at a touch', () => {
    const t = table(2)
    t.send(0, { t: 'start' })
    t.pass(5000, [0, 1])
    const idle: OwnPull = { foot: null, hand: null, body: null }
    t.pass(REST_MS - 1000, [0, 1], idle)
    expect(t.room.running).toBe(true)
    t.pass(2000, [0, 1], idle)
    expect(t.room.running).toBe(false)
    const { ride } = t.room.toJSON()
    expect(t.pass(10_000, [0, 1], idle)).toEqual([])
    const again = rides(t.pass(300, [0]))
    expect(again[0].ride.t - ride!.t).toBeLessThan(0.3)
    expect(t.room.running).toBe(true)
  })

  it('survives a restart of the server with a few seconds lost', () => {
    const t = table(2)
    t.send(0, { t: 'start' })
    const { ride } = rides(t.pass(8000, [0, 1])).at(-1)!
    t.restart()
    t.back(0)
    expect(t.see(0).ride!.t).toBeGreaterThan(ride.t - 5.2)
    expect(t.room.running).toBe(true)
  })

  it('ends at the fair and can begin again', () => {
    const t = table(1)
    t.send(0, { t: 'start' })
    // The rider only rings now and then, so the bear takes itself there.
    const heard: BearServerMsg[] = []
    while (t.room.running && heard.length < 5000) {
      heard.push(...t.pass(30_000))
      t.room.hear(0, { t: 'bell' }, t.now())
    }
    const over = heard.at(-1) as { t: 'room'; room: BearSnapshot }
    expect(over.room).toMatchObject({ phase: 'over', ride: { done: true } })
    expect(over.room.medals).toHaveLength(over.room.players.length)
    t.restart()
    t.back(0)
    expect(t.see(0).medals, 'and they stay').toEqual(over.room.medals)
    expect(t.room.running).toBe(false)
    expect(t.room.nextAlarm()).toBeGreaterThan(t.now() + EXPIRY_MS - 60_000)
    t.send(0, { t: 'again' })
    expect(t.see(0)).toMatchObject({ phase: 'lobby', ride: null })
  })

  it('lets the riders change places on the way, if the host wants it', () => {
    const t = table(3)
    t.send(1, { t: 'swap', on: true })
    expect(t.to(0), 'only the host').toEqual([])
    t.send(0, { t: 'swap', on: true })
    expect(t.see(2).swap).toBe(true)
    t.send(0, { t: 'start' })
    const heard = t.pass(SWAP_S * 1000 + 1000, [0, 1, 2])
    const told = heard.filter((m) => m.t === 'room')
    expect(told).toHaveLength(1)
    expect((told[0] as { room: BearSnapshot }).room.players.map((p) => p.parts)).toEqual([['rightFoot', 'rightHand'], ['body'], ['leftFoot', 'leftHand']])
    const idle: OwnPull = { foot: null, hand: null, body: null }
    expect(rides(t.pass(300, [0, 1, 2], idle)).at(-1)!.pulls.body, 'held until somebody can take it').toBe('auto')
    t.pass(2000, [0, 1, 2], idle)
    expect(rides(t.pass(200, [0, 1, 2], { ...idle, body: 0.4 })).at(-1)!.pulls).toMatchObject({ body: 0.4, leftFoot: null })
    t.restart()
    t.back(1)
    expect(t.see(1).players[1].parts, 'and it outlives the server').toEqual(['body'])
    t.send(0, { t: 'swap', on: false })
    expect(t.room.toJSON().swap, 'not during the ride').toBe(true)
  })

  it('never sends a token or a Telegram id', () => {
    const t = table(3)
    t.send(0, { t: 'start' })
    const all = JSON.stringify([...t.to(0), ...t.pass(500, [0, 1, 2])])
    expect(all).not.toMatch(/secret|70[0-9]"|tgId/)
  })
})

describe('what a rider may send', () => {
  it('is cleaned and limited', () => {
    expect(parseBearMsg('{"t":"pull","n":3,"pull":{"foot":9,"hand":null,"body":-0.5,"x":1}}')).toEqual({ t: 'pull', n: 3, pull: { foot: 1.2, hand: null, body: -0.5 } })
    for (const bad of ['{"t":"pull","n":3,"pull":{"foot":"1","hand":null,"body":0}}', '{"t":"pull","n":-1,"pull":{"foot":1,"hand":null,"body":0}}', '{"t":"pull","n":1}', '{"t":"fly"}', 'x']) expect(parseBearMsg(bad)).toBeNull()
    expect(parseBearMsg('{"t":"bell","n":1}')).toEqual({ t: 'bell' })
    expect(parseBearMsg('{"t":"swap","on":true}')).toEqual({ t: 'swap', on: true })
    expect(parseBearMsg('{"t":"swap","on":1}')).toBeNull()
    expect(parseBearMsg('{"t":"split","split":"roles"}')).toEqual({ t: 'split', split: 'roles' })
    expect(parseBearMsg('{"t":"split","split":"x"}')).toBeNull()
  })
})

describe('how two share the bear', () => {
  const parts = (t: ReturnType<typeof table>) => t.see(0).players.map((p) => p.parts.join())
  it('is by halves unless the host chooses the pedals and the bars', () => {
    const t = table(2)
    expect(parts(t)).toEqual(['leftFoot,leftHand', 'rightFoot,rightHand'])
    t.send(1, { t: 'split', split: 'roles' })
    t.send(0, { t: 'split', split: 'roles' })
    expect(parts(t)).toEqual(['leftFoot,rightFoot', 'leftHand,rightHand'])
    // Both at once only make sense while they change places.
    t.send(0, { t: 'split', split: 'both' })
    expect(t.see(0).split).toBe('halves')
    t.send(0, { t: 'swap', on: true })
    expect(t.see(0).split).toBe('both')
  })

  it('changes only within the way that is chosen', () => {
    const t = table(2)
    t.send(0, { t: 'swap', on: true })
    t.send(0, { t: 'split', split: 'roles' })
    t.send(0, { t: 'start' })
    expect(parts(t)).toEqual(['leftFoot,rightFoot', 'leftHand,rightHand'])
    t.pass(SWAP_S * 1000 + 500, [0, 1])
    t.drop(1)
    expect(parts(t)).toEqual(['leftHand,rightHand', 'leftFoot,rightFoot'])
  })

  it('says nothing to three', () => {
    const t = table(3)
    t.send(0, { t: 'split', split: 'roles' })
    expect(parts(t)).toEqual(['leftFoot,leftHand', 'rightFoot,rightHand', 'body'])
  })
})
