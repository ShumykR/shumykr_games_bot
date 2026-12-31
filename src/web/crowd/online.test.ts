import { describe, expect, it } from 'vitest'
import { whereIs } from '../../crowd/field'
import { seededRng } from '../../engine/testRng'
import { BEAT_MS, CrowdRoomCore, type CrowdOut } from '../../server/CrowdRoomCore'
import { parseCrowdMsg } from '../../shared/crowdValidate'
import type { Platform, SocketLike } from '../session/platform'
import { OnlineCrowd, type OnlineState } from './online'

/** Two phones and a server in one time; messages take `delay` ms each way, give or take a third. */
function world(delay: number) {
  let now = 1_000_000
  const rng = seededRng(6)
  const post: { at: number; run: () => void }[] = []
  const core = CrowdRoomCore.create('ABC234', now)
  const sockets: SocketLike[] = []
  const free = [0, 0, 0, 0] // messages keep their order
  let wobble = 0
  const later = (way: number, run: () => void) => {
    free[way] = Math.max(free[way], now + delay * (1 + 0.33 * Math.sin(++wobble)))
    post.push({ at: free[way], run })
  }
  const deliver = (out: CrowdOut[]) => out.forEach(({ to, msg }) => {
    const data = JSON.stringify(msg)
    later(to, () => sockets[to].onmessage?.({ data }))
  })
  const states: OnlineState[] = []
  const phones = [0, 1].map((seat) => {
    const socket: SocketLike = {
      onopen: null, onmessage: null, onclose: null, close() {},
      send: (data) => later(2 + seat, () => {
        const msg = parseCrowdMsg(data)!
        deliver(msg.t === 'hello' ? core.join(msg.token, msg.profile, now).out : core.handle(seat, msg, now, rng))
      }),
    }
    sockets.push(socket)
    const platform: Platform = { connect: () => socket, isOnline: () => true, now: () => now, listen: () => () => {}, read: () => null, write: () => {} }
    const phone = new OnlineCrowd('ws://x', { token: `token-${seat}-secret`, profile: { nick: `Г${seat}`, avatar: 0 } }, platform)
    phone.watch((s) => (states[seat] = s))
    phone.start()
    socket.onopen!()
    return phone
  })
  const pass = (ms: number, frame: () => void = () => {}) => {
    for (const end = now + ms; now < end; now++) {
      for (let i = 0; i < post.length; i++) if (post[i].at <= now) post.splice(i--, 1)[0].run()
      if (now % BEAT_MS === 0) deliver(core.run(now, rng).out)
      if (now % 16 === 0) frame()
    }
  }
  return { phones, states, pass, core }
}

describe('a round in a room', () => {
  it('moves people evenly although the news comes unevenly', () => {
    const { phones, states, pass } = world(150)
    pass(500)
    phones[0].send({ t: 'start' })
    pass(600)
    let before: (readonly [number, number])[] = []
    let leap = 0
    let back = 0
    let clock = 0
    pass(30_000, () => {
      const round = states[1].round!
      round.advance(0.016)
      back = Math.max(back, clock - round.now)
      clock = round.now
      const at = round.view.guests.map((g) => whereIs(g.leg, round.now).p)
      at.forEach((p, i) => before[i] && (leap = Math.max(leap, Math.hypot(p[0] - before[i][0], p[1] - before[i][1]))))
      before = at
    })
    expect(back).toBe(0)
    // A person who turns round on the way may be a step behind on the screen.
    expect(leap).toBeLessThan(3)
  })

  it('shows the player where the server has them, and the points after the round', () => {
    const { phones, states, pass, core } = world(80)
    pass(500)
    phones[0].send({ t: 'start' })
    pass(500)
    const round = states[0].round!
    round.go([4, 14], false)
    pass(30_000, () => round.advance(0.016))
    const { fair } = core.toJSON()
    expect(round.view.guests).toEqual(JSON.parse(JSON.stringify(fair!.guests)))
    expect(whereIs(round.view.guests[round.view.me.guest].leg, round.now).p).toEqual([4, 14])
    expect(round.results()).toBeNull()
    pass(170_000, () => round.advance(0.016))
    expect(states[0].round).toBe(round)
    expect(states[0].room!.phase).toBe('pause')
    expect(round.results()).toHaveLength(4)
    expect(round.nameOf(1)).toBe('Г1')
    phones[0].send({ t: 'next' })
    pass(500)
    expect(states[0].round).not.toBe(round)
    expect(states[0].round!.view.over).toBe(false)
  })
})
