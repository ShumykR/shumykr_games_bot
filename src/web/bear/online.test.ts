import { describe, expect, it } from 'vitest'
import { autopilot } from '../../bear/autopilot'
import { seededRng } from '../../engine/testRng'
import type { Ride } from '../../bear/ride'
import { BearRoomCore, REST_MS, TICK_MS, type BearOut } from '../../server/BearRoomCore'
import { parseBearMsg } from '../../shared/bearValidate'
import type { Platform, SocketLike } from '../session/platform'
import { OnlineBear } from './online'

/** Phones and a server in one time, with messages that take `delay` ms each way, give or take a third. */
function world(delays: number[]) {
  let now = 1_000_000
  const post: { at: number; run: () => void }[] = []
  const later = (ms: number, run: () => void) => post.push({ at: now + ms, run })
  const core = BearRoomCore.create('ABC234', now)
  const sockets: SocketLike[] = []
  let wobble = 0
  const deliver = (out: BearOut[]) => {
    for (const { to, msg } of out) {
      const data = JSON.stringify(msg)
      later(delays[to] * (1 + 0.3 * Math.sin(++wobble)), () => sockets[to].onmessage?.({ data }))
    }
  }
  const phones = delays.map((delay, seat) => {
    const socket: SocketLike = {
      onopen: null, onmessage: null, onclose: null, close() {},
      send: (data) => void later(delay, () => {
        const msg = parseBearMsg(data)!
        if (msg.t === 'hello') return deliver(core.join(msg.token, msg.profile, now).out)
        deliver(core.handle(seat, msg, now, seededRng(5)))
      }),
    }
    sockets.push(socket)
    const platform: Platform = { connect: () => socket, isOnline: () => true, now: () => now, listen: () => () => {}, read: () => null, write: () => {} }
    const phone = new OnlineBear('ws://x', { token: `token-${seat}-secret`, profile: { nick: `Г${seat}`, avatar: 0 } }, platform)
    phone.start()
    socket.onopen!()
    return phone
  })
  let next = now
  const pass = (ms: number, frame: () => void = () => {}) => {
    for (const end = now + ms; now < end; now++) {
      for (let i = post.length - 1; i >= 0; i--) if (post[i].at <= now) post.splice(i, 1)[0].run()
      if (now >= next) {
        next += TICK_MS
        deliver(core.run(now).out)
      }
      if (now % 16 === 0) frame()
    }
  }
  return { phones, pass, core }
}

/** Two riders, each half a bear, steer by what their own phone shows. */
function together(delay: number) {
  const { phones, pass, core } = world([delay, delay])
  pass(1000)
  phones[0].send({ t: 'start' })
  pass(delay * 3 + 100)
  const last: (Ride | null)[] = [null, null]
  let jump = 0
  let gap = 0
  let frames = 0
  const seen = new Set<number>()
  pass(60_000, () => {
    const rides = phones.map((phone, i) => {
      const view = phone.advance()
      if (!view) return null
      const { ride } = view
      if (last[i] && ride.falls === last[i]!.falls && !ride.down) jump = Math.max(jump, Math.abs(ride.x - last[i]!.x), Math.abs(ride.d - last[i]!.d))
      last[i] = ride
      phone.hold('hand', autopilot(ride, 'leftHand'))
      if (view.pulls.leftFoot === null || view.pulls.rightFoot === null) phone.turn(0.05)
      phone.turn(0.1 * (1 + 0.3 * Math.sin(ride.t * 2 + i)))
      return ride
    })
    if (rides[0] && rides[1] && !rides[0].down && !rides[1].down) {
      frames++
      gap += Math.hypot(rides[0].x - rides[1].x, rides[0].d - rides[1].d)
    }
    if (rides[0]) seen.add(rides[0].falls)
  })
  return { d: (core as unknown as { live: Ride }).live.d, falls: Math.max(...seen), jump, gap: gap / frames, delay: phones[0].delay }
}

describe('two phones and one bear', () => {
  it.each([15, 50, 100, 150])('ride together with %i ms each way', (delay) => {
    const r = together(delay)
    expect(r.delay).toBeGreaterThan(delay * 1.4)
    expect(r.delay).toBeLessThan(delay * 2.6 + 40)
    expect(r.d, 'the bear gets somewhere').toBeGreaterThan(200)
    expect(r.falls).toBeLessThanOrEqual(1)
    expect(r.gap, 'both see nearly the same place').toBeLessThan(0.4)
    expect(r.jump, 'and it does not leap').toBeLessThan(0.45)
  })

  it('stop talking when the ride rests, and wake it with one touch', () => {
    const { phones, pass, core } = world([50, 50])
    pass(1000)
    phones[0].send({ t: 'start' })
    pass(300)
    const frame = () => phones.forEach((phone) => phone.advance())
    pass(REST_MS + 3000, frame)
    expect(core.running).toBe(false)
    expect(phones.map((phone) => phone.resting)).toEqual([true, true])
    const still = phones[0].advance()!.ride.d
    pass(5000, frame)
    expect(phones[0].advance()!.ride.d).toBe(still)
    phones[0].hold('hand', 0)
    pass(400, frame)
    expect(core.running).toBe(true)
    expect(phones.map((phone) => phone.resting)).toEqual([false, false])
  })
})

it('says whose parts the computer moves, and when the rider is back', () => {
  const { phones, pass } = world([60, 60])
  pass(500)
  phones[0].send({ t: 'start' })
  const both = () => phones.forEach((p) => p.advance())
  pass(2000, both)
  expect(phones[0].led([])).toEqual([false, false])
  // The other phone falls silent.
  pass(4000, () => phones[0].advance())
  expect(phones[0].led([false, false])).toEqual([false, true])
  pass(1000, both)
  expect(phones[0].led([false, true])).toEqual([false, false])
})
