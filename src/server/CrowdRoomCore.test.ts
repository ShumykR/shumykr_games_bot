import { describe, expect, it } from 'vitest'
import { STAND_S } from '../crowd/fair'
import { whereIs } from '../crowd/field'
import { seededRng } from '../engine/testRng'
import type { CrowdClientMsg, CrowdServerMsg, CrowdSnapshot } from '../shared/crowdProtocol'
import { parseCrowdMsg } from '../shared/crowdValidate'
import { BEAT_MS, CrowdRoomCore, type CrowdOut } from './CrowdRoomCore'
import { AWAY_MS } from './party'

const T0 = 1_000_000

function table(count: number, bots = 0) {
  const rng = seededRng(5)
  let room = CrowdRoomCore.create('ABC234', T0)
  let now = T0
  let last: CrowdOut[] = []
  const all: CrowdOut[] = []
  const hear = (out: CrowdOut[]) => (all.push(...out), (last = out))
  const who = (i: number) => ({ nick: `Г${i}`, avatar: i })
  const back = (seat: number) => hear(room.join(`token-${seat}-secret`, who(seat), now, 700 + seat).out)
  for (let i = 0; i < count; i++) back(i)
  const send = (seat: number, msg: CrowdClientMsg) => hear(room.handle(seat, msg, now, rng))
  send(0, { t: 'bots', n: bots })
  const fair = () => room.toJSON().fair!
  return {
    get room() { return room }, all, send, back, fair, now: () => now,
    see: (seat: number) => (last.filter((o) => o.to === seat && o.msg.t === 'room').at(-1)?.msg as { room: CrowdSnapshot }).room,
    to: (seat: number) => last.filter((o) => o.to === seat).map((o) => o.msg),
    drop: (seat: number) => hear(room.disconnect(seat, now)),
    wait: (ms: number) => (now += ms),
    pass: (seconds: number) => {
      const out: CrowdOut[] = []
      for (let i = 0; i < (seconds * 1000) / BEAT_MS; i++) {
        now += BEAT_MS
        out.push(...room.run(now, rng).out)
      }
      return hear(out)
    },
    /** One stands beside the other and says so. */
    catch: (hunter: number, prey: number) => {
      const f = fair()
      const [a, b] = [hunter, prey].map((s) => f.guests[f.seats[room.toJSON().seats[s].plays!].guest])
      a.leg = { way: [whereIs(b.leg, f.t).p], at: f.t, speed: 4 }
      send(hunter, { t: 'expose', guest: f.guests.indexOf(b) })
    },
    restart: () => (room = CrowdRoomCore.fromJSON(JSON.parse(JSON.stringify(room.toJSON())))),
  }
}
const kinds = (msgs: CrowdServerMsg[]) => msgs.map((m) => m.t)

describe('a room of the crowd', () => {
  it('begins when the host says so, and tells each player of their own guest only', () => {
    const t = table(3)
    t.send(1, { t: 'start' })
    expect(t.to(1)).toEqual([])
    t.send(0, { t: 'start' })
    expect(kinds(t.to(1))).toEqual(['room', 'fair'])
    const { seats } = t.fair()
    const [, fair] = t.to(1) as [unknown, { view: { me: { guest: number } } }]
    expect(fair.view.me.guest).toBe(seats[1].guest)
    expect(t.see(1)).toMatchObject({ phase: 'round', me: 1, names: [{ nick: 'Г0' }, { nick: 'Г1' }, { nick: 'Г2' }] })
  })

  it('needs two, and the computer fills the fair up to four', () => {
    const t = table(1)
    t.send(0, { t: 'start' })
    expect(t.see(0).phase).toBe('lobby')
    t.send(0, { t: 'bots', n: 3 })
    expect(t.see(0).bots).toBe(3)
    t.back(1)
    expect(t.see(0).bots).toBe(2)
    t.send(0, { t: 'start' })
    expect(t.see(0).names!.filter((n) => n.bot)).toHaveLength(2)
    expect(t.fair().seats).toHaveLength(4)
  })

  it('plays three rounds, adds up the points and begins anew', () => {
    const t = table(3)
    t.send(0, { t: 'start' })
    const guests = [t.fair().seats.map((s) => s.guest).join()]
    for (let round = 0; round < 3; round++) {
      t.catch(0, 1)
      t.catch(0, 2)
      t.pass(30) // The last one has twenty seconds.
      expect(t.see(1).phase).toBe(round < 2 ? 'pause' : 'over')
      expect(t.see(1).results).toHaveLength(3)
      expect(t.see(1).players[0].total).toBeGreaterThanOrEqual(4 * (round + 1))
      expect(t.see(1).fair!.over).toBe(true)
      expect(t.room.running).toBe(false)
      if (round === 2) break
      t.send(1, { t: 'next' })
      expect(t.to(1)).toEqual([])
      t.send(0, { t: 'next' })
      expect(t.see(2)).toMatchObject({ phase: 'round', round: round + 1 })
      guests.push(t.fair().seats.map((s) => s.guest).join())
    }
    expect(new Set(guests).size).toBe(3) // the guests are other ones each time
    expect(t.room.report()).toMatchObject({ status: 'over', players: [{ id: 700 }, { id: 701 }, { id: 702 }] })
    t.send(2, { t: 'again' })
    expect(t.see(0)).toMatchObject({ phase: 'lobby', round: 0, players: [{ total: 0 }, { total: 0 }, { total: 0 }] })
  })

  it('lets a late friend in from the next round', () => {
    const t = table(3)
    t.send(0, { t: 'start' })
    t.back(3)
    expect(kinds(t.to(3))).toEqual(['room'])
    expect(t.see(3).me).toBeUndefined()
    // The others are not disturbed.
    expect(t.to(0)).toEqual([])
    t.send(3, { t: 'expose', guest: 5 })
    t.catch(0, 1)
    t.catch(0, 2)
    t.pass(30)
    expect(t.see(3)).toMatchObject({ phase: 'pause' })
    expect(t.see(3).fair).toBeUndefined()
    t.send(0, { t: 'next' })
    expect(t.see(3).me).toBe(3)
    expect(t.fair().seats).toHaveLength(4)
  })

  it('sits out whoever left long ago, and keeps their points', () => {
    const t = table(3)
    t.send(0, { t: 'start' })
    t.catch(1, 2)
    t.catch(1, 0)
    t.pass(30)
    t.drop(1)
    expect(t.see(0).players[1].online).toBe(false)
    t.wait(AWAY_MS + 1)
    t.send(0, { t: 'next' })
    expect(t.see(0).names!.map((n) => n.player)).toEqual([0, 2])
    expect(t.see(0).players[1].total).toBeGreaterThanOrEqual(4)
  })

  it('ends the round without waiting for the computer once no friend is at the fair', () => {
    const t = table(2, 2)
    t.send(0, { t: 'start' })
    t.catch(0, 1)
    const f = t.fair()
    const mine = f.seats[0]
    for (const e of mine.errands) e.done = true
    f.guests[mine.guest].leg = { way: [[0, -42]], at: f.t, speed: 4 }
    t.pass(1)
    expect(t.see(0).phase).toBe('pause')
  })

  it('teaches guests the walks of the players, and tells whose they were only afterwards', () => {
    const t = table(3)
    t.send(0, { t: 'start' })
    for (const to of [[0, 6], [24, 0], [-14, -20], [0, 20]] as const) {
      for (const seat of [0, 1, 2]) t.send(seat, { t: 'go', to, run: false })
      t.pass(STAND_S + 6)
    }
    t.catch(0, 1)
    t.catch(0, 2)
    t.pass(30)
    expect(t.see(0).likes).toEqual([])
    t.send(0, { t: 'next' })
    expect(JSON.stringify(t.to(0))).not.toMatch(/like|habit/)
    t.catch(0, 1)
    t.catch(0, 2)
    t.pass(30)
    expect(t.see(0).likes).toHaveLength(13)
  })
})

describe('what a phone may learn', () => {
  it('never sends a token, a Telegram id or, during a round, who is a player', () => {
    const t = table(4)
    t.send(0, { t: 'start' })
    const from = t.all.length
    t.send(1, { t: 'go', to: [3, 3], run: false })
    t.pass(20)
    const others = new Set(t.fair().seats.map((s) => s.guest))
    for (const { to, msg } of t.all.slice(from)) {
      const text = JSON.stringify(msg)
      expect(text).not.toMatch(/token|secret|tgId|away|minds|habits|"seats"/)
      if (msg.t !== 'news') continue
      for (const [i, guest] of msg.news.guests ?? []) expect(Object.keys(guest), `${to}: ${others.has(i)}`).toEqual(['coat', 'hat', 'leg'])
    }
    expect(JSON.stringify(t.all)).not.toMatch(/token|secret|tgId|"70\d"/)
  })

  it('does not say who has lost the connection, nor when they are back', () => {
    const t = table(3)
    t.send(0, { t: 'start' })
    t.pass(2)
    t.drop(0) // the host at that
    expect(t.all.at(-1)).toBeDefined()
    expect(t.to(1)).toEqual([])
    t.pass(20)
    expect(kinds(t.to(1)).every((k) => k === 'news')).toBe(true)
    expect(t.fair().seats[0].walks.length).toBeGreaterThan(1) // the computer leads the guest
    t.back(0)
    expect(t.to(1)).toEqual([])
    expect(kinds(t.to(0))).toEqual(['room', 'fair'])
    expect(t.see(0).players.map((p) => p.online)).toEqual([true, true, true])
    expect(t.fair().seats[0].away).toBeUndefined()
  })

  it('goes on after a restart of the server', () => {
    const t = table(2, 2)
    t.send(0, { t: 'start' })
    t.pass(10)
    t.restart()
    t.pass(1)
    expect(kinds(t.to(0))[0]).toBe('fair')
    expect(t.fair().t).toBeGreaterThan(10)
  })

  it('stops while nobody is there', () => {
    const t = table(2)
    t.send(0, { t: 'start' })
    t.drop(0)
    t.drop(1)
    expect(t.room.running).toBe(false)
    const { t: at } = t.fair()
    t.pass(10)
    expect(t.fair().t).toBe(at)
  })
})

it('takes only what a phone may send', () => {
  const parse = (msg: unknown) => parseCrowdMsg(JSON.stringify(msg))
  expect(parse({ t: 'go', to: [1, 900], run: true, more: 1 })).toEqual({ t: 'go', to: [1, 96], run: true })
  for (const bad of [{ t: 'go', to: [1], run: true }, { t: 'go', to: ['1', 2], run: true }, { t: 'go', to: [1, 2] }, { t: 'expose', guest: 40 }, { t: 'expose', guest: 1.5 }, { t: 'ring', place: 'x' }, { t: 'bots', n: 4 }, { t: 'x' }]) expect(parse(bad)).toBeNull()
  expect(parse({ t: 'ring', place: 'well' })).toEqual({ t: 'ring', place: 'well' })
})
