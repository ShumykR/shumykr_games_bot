import { describe, expect, it } from 'vitest'
import { seededRng } from '../../engine/testRng'
import { Pilot } from '../../rail/pilot'
import { TICK, type Ride, type RideEvent } from '../../rail/ride'
import { RailRoomCore, TICK_MS, type RailOut } from '../../server/RailRoomCore'
import { parseRailMsg } from '../../shared/railValidate'
import type { Platform, SocketLike } from '../session/platform'
import { OnlineRail, type OnlineState } from './online'

/** Phones and a server in one time; messages take `delay` ms each way, give or take a third. */
function world(delay: number, players = 2) {
  let now = 1_000_000
  const rng = seededRng(6)
  const post: { at: number; run: () => void }[] = []
  const core = RailRoomCore.create('ABC234', now)
  const sockets: SocketLike[] = []
  const free: number[] = Array(players * 2).fill(0) // messages keep their order
  let wobble = 0
  const later = (way: number, run: () => void) => {
    free[way] = Math.max(free[way], now + delay * (1 + 0.33 * Math.sin(++wobble)))
    post.push({ at: free[way], run })
  }
  const deliver = (out: RailOut[]) => out.forEach(({ to, msg }) => {
    const data = JSON.stringify(msg)
    later(to, () => sockets[to].onmessage?.({ data }))
  })
  const states: OnlineState[] = []
  const phones = Array.from({ length: players }, (_, seat) => {
    const platform: Platform = {
      connect: () => {
        const socket: SocketLike = {
          onopen: null, onmessage: null, onclose: null, close() {},
          send: (data) => later(players + seat, () => {
            const msg = parseRailMsg(data)!
            deliver(msg.t === 'hello' ? core.join(msg.token, msg.profile, now).out : core.hear(seat, msg, now) ? [] : core.handle(seat, msg, now, rng))
          }),
        }
        return (sockets[seat] = socket)
      },
      isOnline: () => true, now: () => now, listen: () => () => {}, read: () => null, write: () => {},
    }
    const phone = new OnlineRail('ws://x', { token: `token-${seat}-secret`, profile: { nick: `Г${seat}`, avatar: 0 } }, platform)
    phone.watch((s) => (states[seat] = s))
    phone.start()
    sockets[seat].onopen!()
    return phone
  })
  const pass = (ms: number, frame: () => void = () => {}) => {
    for (const end = now + ms; now < end; now++) {
      for (let i = 0; i < post.length; i++) if (post[i].at <= now) post.splice(i--, 1)[0].run()
      if (now % TICK_MS === 0) deliver(core.run(now, rng).out)
      if (now % 16 === 0) frame()
    }
  }
  const start = () => {
    pass(1000)
    phones[0].send({ t: 'start' })
    pass(1000, () => states.forEach((s) => s.ride?.advance(0.016)))
  }
  return { phones, states, pass, core, start, sockets, rng, get ride() { return core.toJSON().ride! } }
}
/** Where a doll is drawn. */
const placeOf = (r: Ride, i: number, now: number) => {
  const u = r.units[i]
  const p = u.works || now >= u.until ? 1 : Math.max(0, (now - u.at) / (u.until - u.at))
  return [u.from[0] + (u.x - u.from[0]) * p, u.from[1] + (u.y - u.from[1]) * p] as const
}
const known = (r: Ride) => JSON.parse(JSON.stringify({ ...r, events: [] }))

describe('a ride in a room', () => {
  it('moves dolls and the train evenly although the news comes unevenly', () => {
    const w = world(120)
    w.start()
    const pilots = [0, 1].map((i) => new Pilot(i, 0.5))
    let before: (readonly [number, number])[] = []
    let [leap, back, clock, train, trainBack] = [0, 0, 0, 0, 0]
    w.pass(60_000, () => {
      const game = w.states[1].ride!
      game.advance(0.016)
      if (w.ride.phase === 'ride') pilots.forEach((p) => p.play(w.ride, 0.016, w.rng))
      back = Math.max(back, clock - game.now)
      clock = game.now
      if (game.ride.down === null) {
        trainBack = Math.max(trainBack, train - game.ride.s)
        train = game.ride.s
      }
      const at = game.ride.units.map((_, i) => placeOf(game.ride, i, game.now))
      at.forEach((p, i) => before[i] && (leap = Math.max(leap, Math.hypot(p[0] - before[i][0], p[1] - before[i][1]))))
      before = at
    })
    expect(back).toBe(0)
    expect(trainBack).toBe(0)
    // Fast as it goes, a step of a frame is a fraction of a cell.
    expect(leap).toBeLessThan(0.75)
    expect(w.ride.laid).toBeGreaterThan(3)
    w.pass(1000, () => w.states.forEach((s) => s.ride!.advance(0.016)))
  })

  it('marks a touch at once and keeps the mark until the server has it', () => {
    const w = world(150)
    w.start()
    const game = w.states[1].ride!
    const [k] = Object.entries(w.ride.cells).find(([, what]) => what === 'tree')!
    const [x, y] = k.split(',').map(Number)
    game.touch(x, y)
    expect(game.ride.units[1].jobs).toMatchObject([{ k: 'cut', x, y }])
    let lost = 0
    let most = 0
    w.pass(600, () => {
      game.advance(0.016)
      const marks = game.ride.units[1].jobs.filter((j) => j.x === x && j.y === y).length
      lost += +!marks
      most = Math.max(most, marks)
    })
    expect([lost, most]).toEqual([0, 1])
    expect(w.ride.units[1].jobs).toMatchObject([{ k: 'cut', x, y }])
    // The same touch again takes it back, everywhere.
    if (!w.ride.units[1].works) {
      game.touch(x, y)
      expect(game.ride.units[1].jobs).toEqual([])
      w.pass(600, () => game.advance(0.016))
      expect(w.ride.units[1].jobs).toEqual([])
    }
  })

  it('has the same carpet as the server in the end, and hears of everything once', () => {
    const w = world(60)
    w.start()
    const pilots = [0, 1].map((i) => new Pilot(i, 0.5))
    const heard: RideEvent[][] = [[], []]
    const frame = () => w.states.forEach((s, i) => {
      s.ride!.advance(0.016)
      heard[i].push(...s.ride!.heard())
    })
    w.pass(40_000, () => {
      pilots.forEach((p) => {
        p.play(w.ride, 0.016, w.rng)
      })
      frame()
    })
    // Nobody is there: the ride stands, and all that was sent arrives.
    const { ride } = w
    const seats = w.core.toJSON().seats
    seats.forEach((s) => (s.online = false))
    w.pass(1500, frame)
    for (const s of w.states) expect(known(s.ride!.ride)).toEqual(known(ride))
    expect(heard[0]).toEqual(heard[1])
    expect(heard[0].filter((e) => e.k === 'lay')).toHaveLength(ride.laid)
  })

  it('goes on after a lost connection, with the same ride', () => {
    const w = world(60)
    w.start()
    const game = w.states[1].ride
    w.core.disconnect(1, 1_002_100)
    w.sockets[1].onmessage = null
    w.pass(6000, () => w.states.forEach((s) => s.ride!.advance(0.016)))
    expect(w.ride.units[1].bot).toBe(true)
    expect(w.states[0].ride!.names).toEqual(['Г0', 'Г1', null])
    w.phones[1].start()
    w.sockets[1].onopen!()
    w.pass(1500, () => w.states.forEach((s) => s.ride!.advance(0.016)))
    expect(w.states[1].ride).toBe(game)
    expect(w.ride.units[1].bot).toBeUndefined()
    expect(Math.abs(game!.now - w.ride.t)).toBeLessThan(0.6)
  })

  it('does not gather news while the page is hidden', () => {
    const w = world(60)
    w.start()
    w.pass(20_000) // no frames
    const game = w.states[0].ride!
    game.advance(0.016)
    expect(w.ride.t - game.now).toBeLessThan(0.5)
    expect(w.ride.t).toBeGreaterThan(20 * (1 - TICK))
  })
})
