import { describe, expect, it } from 'vitest'
import { seededRng } from '../engine/testRng'
import { pointsOf } from '../rail/points'
import { wagon } from '../rail/ride'
import { parseRailMsg } from '../shared/railValidate'
import { RAIL_VERSION, type RailServerMsg, type RailSnapshot } from '../shared/railProtocol'
import { AWAY_MS } from './party'
import { GONE_MS, RailRoomCore, REST_MS, TICK_MS, VOTE_MS, type RailOut } from './RailRoomCore'

const T0 = 1_000_000
const token = (i: number) => `token-${i}`.padEnd(24, 'x')
const who = (i: number) => ({ nick: `Player ${i}`, avatar: i })

function room(players: number, v: number | undefined = RAIL_VERSION) {
  const rng = seededRng(5)
  let core = RailRoomCore.create('ABC234', T0)
  let now = T0
  const last: RailSnapshot[] = []
  const news: Extract<RailServerMsg, { t: 'news' }>[] = []
  // What goes over the wire is a copy.
  const hear = (out: RailOut[]) => {
    for (const { to, msg } of JSON.parse(JSON.stringify(out)) as RailOut[]) {
      if (msg.t === 'room') last[to] = msg.room
      else if (msg.t === 'news' && !to) news.push(msg)
    }
    return out
  }
  for (let i = 0; i < players; i++) hear(core.join(token(i), who(i), now, 7000 + i, v).out)
  const run = (ms: number) => {
    for (const end = now + ms; now < end; now += TICK_MS) hear(core.run(now, rng).out)
  }
  return {
    get core() { return core },
    get now() { return now },
    get ride() { return core.toJSON().ride! },
    last, news, run, hear,
    say: (seat: number, msg: object) => hear(core.handle(seat, parseRailMsg(JSON.stringify(msg))!, now, rng)),
    join: (i: number, v: number | undefined = RAIL_VERSION) => hear(core.join(token(i), who(i), now, 7000 + i, v).out),
    leave: (i: number) => hear(core.disconnect(i, now)),
    restart: () => void (core = RailRoomCore.fromJSON(core.toJSON())),
    /** The train is at the station: only the way there is left out. */
    arrive: () => {
      const r = core.toJSON().ride!
      r.track.push(...Array.from({ length: r.pre[0][1] - 9 }, (_, i): [number, number] => [r.pre[0][0], 9 + i]), ...r.pre)
      Object.assign(r, { linked: true, waits: 0, begun: true, s: r.track.length - 4 })
      run(3000)
    },
  }
}

describe('the room of the railway', () => {
  it('has a doll for everybody, and a helper only for one or two who want it', () => {
    const units = [1, 2, 3].map((n) => {
      const t = room(n)
      t.say(0, { t: 'start' })
      return t.ride.units.map((u) => !!u.bot)
    })
    expect(units).toEqual([[false, true], [false, false, true], [false, false, false]])
    const t = room(2)
    t.say(1, { t: 'set', helper: false }) // not the host
    expect(t.last[0].helper).toBe(true)
    t.say(0, { t: 'set', helper: false })
    t.say(1, { t: 'start' })
    expect(t.last[0].phase).toBe('lobby')
    t.say(0, { t: 'start' })
    expect(t.ride.units).toHaveLength(2)
    expect(t.last[1].players.map((p) => p.unit)).toEqual([0, 1])
    // The more there are, the faster the train.
    const six = room(6)
    six.say(0, { t: 'start' })
    expect(six.ride.haste).toBeGreaterThan(t.ride.haste)
    expect(six.core.join(token(9), who(9), T0, null, RAIL_VERSION)).toMatchObject({ seat: null, error: 'full' })
  })

  it('takes the touches of each for their own doll, and tells which it has taken', () => {
    const t = room(2)
    t.say(0, { t: 'start' })
    t.run(300)
    expect(t.core.hear(1, { t: 'touch', n: 77, x: 8, y: 3 }, t.now)).toBe(true)
    t.run(200)
    expect(t.ride.units[0].jobs).toEqual([])
    expect(t.ride.units[1].jobs).toEqual([{ k: 'go', x: 8, y: 3 }])
    const out = t.core.run(t.now, seededRng(1)).out
    expect(out.map(({ msg }) => msg.t === 'news' && msg.ack)).toEqual([0, 77])
  })

  it('never sends a token or a Telegram id', () => {
    const t = room(3)
    const wire = JSON.stringify([t.say(0, { t: 'start' }), t.join(1), t.core.run(t.now, seededRng(1))])
    expect(wire).not.toContain('token-')
    expect(wire).not.toContain('700')
  })

  it('lets the computer lead the doll of one who is gone, and puts their rails back', () => {
    const t = room(3)
    t.say(0, { t: 'start' })
    t.run(500)
    Object.assign(t.ride.units[1], { hand: 'rail', n: 2, jobs: [{ k: 'go', x: 0, y: 0 }] })
    t.leave(1)
    t.run(GONE_MS - 500)
    expect(t.ride.units[1].bot).toBeUndefined()
    t.run(1000)
    expect(t.ride.units[1].bot).toBe(true)
    expect(t.ride.units[1].hand).not.toBe('rail')
    expect(t.ride.stock.rail).toBe(2)
    t.run(8000)
    expect(t.ride.units[1].jobs.length + t.ride.units[1].n).toBeGreaterThan(0) // it works
    t.join(1)
    expect(t.last[1].you).toBe(1)
    t.run(300)
    expect(t.ride.units[1].bot).toBeUndefined()
    expect(t.ride.units).toHaveLength(3)
  })

  it('waits while nobody touches anything or nobody is there, and goes on from there', () => {
    const t = room(2)
    t.say(0, { t: 'start' })
    t.run(REST_MS + 1000)
    expect(t.core.running).toBe(false)
    expect(t.last[0].rest).toBe(true)
    const { t: stopped } = t.ride
    t.run(5000)
    expect(t.ride.t).toBe(stopped)
    t.core.hear(0, { t: 'touch', n: 1, x: 4, y: 12 }, t.now)
    expect(t.core.running).toBe(true)
    t.run(1000)
    expect(t.last[1].rest).toBeUndefined()
    expect(t.ride.t - stopped).toBeLessThan(1.2)
    t.leave(0)
    t.leave(1)
    expect(t.core.running).toBe(false)
  })

  it('goes on after the server has been started anew', () => {
    const t = room(2)
    t.say(0, { t: 'start' })
    t.run(2000)
    t.restart()
    t.run(1000)
    expect(t.last[0].ride!.t).toBeCloseTo(2, 0)
    expect(t.ride.t).toBeGreaterThan(2.5)
  })

  it('chooses at a station by the majority, sooner if all have chosen', () => {
    const t = room(3)
    t.say(0, { t: 'start' })
    t.run(300)
    t.arrive()
    expect(t.ride.phase).toBe('station')
    const [a, b] = t.last[0].ride!.offer
    expect(t.last[0].vote!.left).toBeGreaterThan(VOTE_MS - 4000)
    t.say(0, { t: 'vote', tool: a })
    t.say(1, { t: 'vote', tool: b })
    t.run(1000)
    expect(t.ride.phase).toBe('station')
    expect(t.last[2].vote!.by).toEqual([a, b, null])
    t.say(2, { t: 'vote', tool: b })
    t.run(300)
    // The road is chosen too.
    expect(t.ride.phase).toBe('station')
    t.say(0, { t: 'vote', road: 'zhytomyr' })
    t.say(1, { t: 'vote', road: 'kyiv' }) // not from here
    t.say(2, { t: 'vote', road: 'vinnytsia' })
    t.run(300)
    expect(t.last[1].vote!.roads).toEqual(['zhytomyr', null, 'vinnytsia'])
    t.say(1, { t: 'vote', road: 'vinnytsia' })
    t.run(300)
    expect(t.ride.towns).toEqual(['rivne', 'vinnytsia'])
    expect(t.ride).toMatchObject({ phase: 'ride', leg: 1 })
    expect(b === 'helper' ? t.ride.units.length : t.ride.tools[b]).toBe(b === 'helper' ? 4 : 1)
  })

  it('leaves the choice to the host if the votes are even and the time is up', () => {
    const t = room(3)
    t.say(0, { t: 'start' })
    t.run(300)
    t.arrive()
    const [a, , c] = t.ride.offer
    t.say(1, { t: 'vote', tool: a })
    t.say(0, { t: 'vote', tool: c })
    t.run(VOTE_MS + 500)
    expect(t.ride.phase).toBe('ride')
    expect(c === 'helper' ? t.ride.units.length : t.ride.tools[c]).toBe(c === 'helper' ? 4 : 1)
  })

  it('lets a late friend out at the next station', () => {
    const t = room(2)
    t.say(0, { t: 'start' })
    t.run(300)
    t.join(2)
    expect(t.last[2].players[2].unit).toBeUndefined()
    t.core.hear(2, { t: 'touch', n: 1, x: 1, y: 1 }, t.now) // nothing to move yet
    t.arrive()
    t.say(2, { t: 'vote', tool: t.ride.offer[0] })
    expect(t.last[0].vote!.by).toEqual([null, null, null])
    const tool = t.ride.offer.find((o) => o !== 'helper')!
    t.say(0, { t: 'vote', tool, road: 'zhytomyr' })
    t.say(1, { t: 'vote', tool, road: 'zhytomyr' })
    t.run(300)
    expect(t.last[0].players[2].unit).toBe(3) // after the helper
    expect(t.ride.units[3].bot).toBeUndefined()
  })

  it('counts the points, remembers the best and starts again without those who left', () => {
    const t = room(3)
    t.say(0, { t: 'start' })
    t.run(300)
    // It falls, and again.
    Object.assign(t.ride, { s: 8.4, waits: 0, crashes: 1 })
    t.run(3000)
    expect(t.last[0]).toMatchObject({ phase: 'over', best: pointsOf(t.ride) })
    expect(t.last[0].best).toBeGreaterThan(0)
    expect(t.core.join(token(8), who(8), t.now, null, RAIL_VERSION)).toMatchObject({ seat: null, error: 'started' })
    t.leave(1)
    t.run(AWAY_MS + 1000)
    t.say(2, { t: 'again' })
    expect(t.last[0]).toMatchObject({ phase: 'lobby', ride: null })
    t.say(0, { t: 'start' })
    expect(t.last[0].players.map((p) => p.unit)).toEqual([0, 1])
    expect(t.ride.units.filter((u) => !u.bot)).toHaveLength(2)
  })

  it('goes by the road the host has chosen', () => {
    const t = room(2)
    t.say(1, { t: 'set', road: 'ternopil' }) // not the host
    expect(t.last[0].road).toBeUndefined()
    t.say(0, { t: 'set', road: 'ternopil' })
    expect(t.last[1].road).toBe('ternopil')
    t.say(0, { t: 'start' })
    expect(t.ride).toMatchObject({ full: true, towns: ['ternopil'] })
  })

  it('goes by the short road with an app that knows no other, and by the whole one when it is new', () => {
    const t = room(1)
    t.join(1, 0)
    expect(t.last[0].players.map((p) => p.old)).toEqual([undefined, true])
    t.say(0, { t: 'start' })
    expect(t.ride.full).toBeUndefined()
    expect(t.ride.towns).toEqual(['rivne', 'zhytomyr'])
    const u = room(1)
    u.join(1, 0)
    u.join(1)
    expect(u.last[0].players[1].old).toBeUndefined()
    u.say(0, { t: 'start' })
    expect(u.ride.full).toBe(true)
    expect(u.core.join(token(5), who(5), u.now)).toMatchObject({ seat: null, error: 'started' })
  })

  it('raises the train sooner together', () => {
    const alone = [1, 2].map((n) => {
      const t = room(2)
      t.say(0, { t: 'start' })
      t.run(300)
      Object.assign(t.ride, { s: 8.4, waits: 0 })
      t.ride.units.pop() // the helper
      t.run(1500)
      expect(t.ride.down).not.toBeNull()
      for (let i = 0; i < n; i++) {
        const [x, y] = wagon(t.ride)
        Object.assign(t.ride.units[i], { x: x + 1, y, from: [x + 1, y] })
        t.core.hear(i, { t: 'touch', n: 1, x, y }, t.now)
      }
      const from = t.now
      while (t.ride.down !== null && t.now - from < 10_000) t.run(100)
      return t.now - from
    })
    expect(alone[1]).toBeLessThan(alone[0] * 0.7)
  })
})

describe('what a player may send', () => {
  it('is only what the game knows', () => {
    expect(parseRailMsg('{"t":"touch","n":3,"x":1.5,"y":2,"evil":1}')).toEqual({ t: 'touch', n: 3, x: 1.5, y: 2 })
    for (const bad of ['{"t":"touch","n":3,"x":"1","y":2}', '{"t":"touch","n":3,"x":1e9,"y":2}', '{"t":"draw","n":-1,"x":1,"y":2}', '{"t":"vote","tool":"gun"}', '{"t":"vote","road":"lviv"}', '{"t":"news"}', 'x']) expect(parseRailMsg(bad)).toBeNull()
    expect(parseRailMsg('{"t":"set","helper":"yes","fast":true}')).toEqual({ t: 'set', fast: true })
  })
})
