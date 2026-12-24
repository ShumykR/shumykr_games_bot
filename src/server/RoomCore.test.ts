import { describe, expect, it } from 'vitest'
import type { MapId } from '../engine'
import { seededRng } from '../engine/testRng'
import { getMap } from '../maps'
import type { Profile, ServerMsg } from '../shared/protocol'
import { EXPIRY_MS, LARGE_MAP_TURN_MS, RoomCore, TURN_MS, type Out } from './RoomCore'
import { randomAction } from '../engine/testPlay'

const T0 = 1_000_000
const ann: Profile = { nick: 'Ann', avatar: 1 }
const bob: Profile = { nick: 'Bob', avatar: 2 }
const TOKENS = ['token-ann-secret', 'token-bob-secret'] as const

function started(seed = 1) {
  const rng = seededRng(seed)
  const core = RoomCore.create('ABC234', 'ukraine', T0)
  core.join(TOKENS[0], ann, T0, rng)
  core.join(TOKENS[1], bob, T0, rng)
  return { core, rng }
}
const game = (core: RoomCore) => core.toJSON().game!
const version = (core: RoomCore) => core.toJSON().version
const rooms = (out: Out[], seat: number) =>
  out.filter((o) => o.to === seat).map((o) => o.msg).filter((m): m is Extract<ServerMsg, { t: 'room' }> => m.t === 'room')
const errors = (out: Out[]) => out.flatMap((o) => (o.msg.t === 'error' ? [o.msg.code] : []))
const endAttack = (core: RoomCore) => ({ t: 'action', version: version(core), action: { t: 'endAttack' } }) as const

describe('joining', () => {
  it('waits for the second player, then starts the game with a deadline', () => {
    const rng = seededRng(1)
    const core = RoomCore.create('ABC234', 'ukraine', T0)
    const first = core.join(TOKENS[0], ann, T0, rng)
    expect(first.seat).toBe(0)
    const waiting = rooms(first.out, 0)[0].room
    expect(waiting).toMatchObject({ code: 'ABC234', mapId: 'ukraine', status: 'waiting', seat: 0, view: null, deadline: null })
    const second = core.join(TOKENS[1], bob, T0 + 5, rng)
    expect(second.seat).toBe(1)
    for (const seat of [0, 1]) {
      const { room } = rooms(second.out, seat)[0]
      expect(room).toMatchObject({ status: 'playing', seat, deadline: T0 + 5 + TURN_MS, now: T0 + 5 })
      expect(room.view!.you).toBe(seat)
      expect(room.players).toEqual([{ ...ann, online: true }, { ...bob, online: true }])
    }
  })

  it('gives the same seat back for the same token, without restarting the game', () => {
    const { core, rng } = started()
    const before = structuredClone(game(core))
    core.disconnect(0, T0 + 1)
    const again = core.join(TOKENS[0], { nick: 'Anna', avatar: 3 }, T0 + 2, rng)
    expect(again.seat).toBe(0)
    expect(game(core)).toEqual(before)
    expect(rooms(again.out, 1)[0].room.players[0]).toEqual({ nick: 'Anna', avatar: 3, online: true })
  })

  it('the creator opening the link twice does not become their own opponent', () => {
    const rng = seededRng(1)
    const core = RoomCore.create('ABC234', 'ukraine', T0)
    core.join(TOKENS[0], ann, T0, rng)
    expect(core.join(TOKENS[0], ann, T0 + 1, rng).seat).toBe(0)
    expect(core.toJSON().seats[1]).toBeNull()
    expect(core.toJSON().game).toBeNull()
  })

  it('does not start against a player who gave the seat up while waiting', () => {
    const rng = seededRng(1)
    const core = RoomCore.create('ABC234', 'ukraine', T0)
    core.join(TOKENS[0], ann, T0, rng)
    core.handle(0, { t: 'leave' }, T0 + 1, rng)
    core.disconnect(0, T0 + 1)
    core.join(TOKENS[1], bob, T0 + 2, rng)
    expect(core.toJSON().game).toBeNull()
    core.join('token-eve-secret', { nick: 'Eve', avatar: 0 }, T0 + 3, rng)
    expect(core.toJSON().game).not.toBeNull()
  })

  it('leaving does nothing once the game has started', () => {
    const { core, rng } = started()
    const before = structuredClone(core.toJSON())
    expect(core.handle(0, { t: 'leave' }, T0 + 1, rng)).toEqual([])
    expect(core.toJSON()).toEqual(before)
  })

  it('keeps the Telegram account of a seat, and tells nobody', () => {
    const rng = seededRng(1)
    const core = RoomCore.create('ABC234', 'ukraine', T0)
    core.join(TOKENS[0], ann, T0, rng, 5_000_000_001)
    core.join(TOKENS[1], bob, T0, rng, null)
    const again = core.join(TOKENS[0], ann, T0 + 1, rng, null)
    expect(core.toJSON().seats.map((s) => s?.tgId)).toEqual([5_000_000_001, undefined])
    expect(JSON.stringify([again.out, core.info()])).not.toContain('5000000001')
  })

  it('rejects a third visitor as full and changes nothing', () => {
    const { core, rng } = started()
    const before = structuredClone(core.toJSON())
    const third = core.join('token-eve-secret', { nick: 'Eve', avatar: 0 }, T0 + 1, rng)
    expect(third).toEqual({ seat: null, error: 'full', out: [] })
    expect(core.toJSON()).toEqual(before)
  })

  it('tells the other player about a disconnect without changing the version', () => {
    const { core } = started()
    const v = version(core)
    const out = core.disconnect(1, T0 + 1)
    expect(rooms(out, 0)[0].room.players[1]!.online).toBe(false)
    expect(version(core)).toBe(v)
  })
})

describe('actions', () => {
  it('applies the action of the player on turn and tells both', () => {
    const { core, rng } = started()
    const seat = game(core).current
    const v = version(core)
    const out = core.handle(seat, endAttack(core), T0 + 1, rng)
    expect(game(core).phase).toBe('maneuver')
    expect(version(core)).toBe(v + 1)
    expect(rooms(out, 0)).toHaveLength(1)
    expect(rooms(out, 1)).toHaveLength(1)
  })

  it('rejects the wrong player', () => {
    const { core, rng } = started()
    const wrong = game(core).current === 0 ? 1 : 0
    const before = structuredClone(core.toJSON())
    const out = core.handle(wrong, endAttack(core), T0 + 1, rng)
    expect(out).toEqual([{ to: wrong, msg: { t: 'error', code: 'illegal' } }])
    expect(core.toJSON()).toEqual(before)
  })

  it('applies a double tap once: the resend is stale', () => {
    const { core, rng } = started()
    const seat = game(core).current
    const msg = endAttack(core)
    core.handle(seat, msg, T0 + 1, rng)
    const after = structuredClone(core.toJSON())
    expect(errors(core.handle(seat, msg, T0 + 2, rng))).toEqual(['stale'])
    expect(core.toJSON()).toEqual(after)
  })

  it('rejects an action before the game has started', () => {
    const rng = seededRng(1)
    const core = RoomCore.create('ABC234', 'ukraine', T0)
    core.join(TOKENS[0], ann, T0, rng)
    expect(errors(core.handle(0, endAttack(core), T0 + 1, rng))).toEqual(['illegal'])
  })

  it('a second hello on a seated socket is a bad message', () => {
    const { core, rng } = started()
    const out = core.handle(0, { t: 'hello', token: TOKENS[0], profile: ann }, T0 + 1, rng)
    expect(errors(out)).toEqual(['bad_message'])
  })

  it('resigning ends the game with an over event for both', () => {
    const { core, rng } = started()
    const out = core.handle(0, { t: 'action', version: version(core), action: { t: 'resign' } }, T0 + 1, rng)
    for (const seat of [0, 1]) {
      expect(rooms(out, seat)[0].events).toContainEqual({ t: 'over', winner: 1 })
      expect(rooms(out, seat)[0].room).toMatchObject({ status: 'over', deadline: null })
    }
  })

  it('restarts the clock only when the turn passes', () => {
    const { core, rng } = started()
    const seat = game(core).current
    core.handle(seat, endAttack(core), T0 + 100, rng)
    expect(core.toJSON().deadline).toBe(T0 + TURN_MS)
    core.handle(seat, { t: 'action', version: version(core), action: { t: 'skipManeuver' } }, T0 + 200, rng)
    core.handle(seat, { t: 'action', version: version(core), action: { t: 'reinforce', placements: {} } }, T0 + 300, rng)
    expect(game(core).current).not.toBe(seat)
    expect(core.toJSON().deadline).toBe(T0 + 300 + TURN_MS)
  })
})

describe('the clock', () => {
  it('finishes the turn at the deadline and sends events and state to both', () => {
    const { core, rng } = started()
    const seat = game(core).current
    expect(core.alarm(T0 + TURN_MS - 1, rng)).toEqual({ out: [], expired: false })
    const { out } = core.alarm(T0 + TURN_MS, rng)
    expect(game(core).current).not.toBe(seat)
    expect(core.toJSON().deadline).toBe(T0 + 2 * TURN_MS)
    for (const to of [0, 1]) {
      const [msg] = rooms(out, to)
      expect(msg.events.map((e) => e.t)).toEqual(['reinforce', 'turn'])
      expect(msg.room.view!.current).not.toBe(seat)
    }
  })

  it('keeps running while a player is disconnected', () => {
    const { core, rng } = started()
    core.disconnect(0, T0 + 1)
    core.disconnect(1, T0 + 1)
    const seat = game(core).current
    core.alarm(T0 + TURN_MS, rng)
    expect(game(core).current).not.toBe(seat)
  })

  it('forfeits on the third consecutive timed-out turn of a player', () => {
    const { core, rng } = started()
    const slow = game(core).current
    const winner = slow === 0 ? 1 : 0
    let out: Out[] = []
    let now = T0
    // slow, fast, slow, fast, slow: every turn times out
    for (let i = 0; i < 5; i++) {
      now += TURN_MS
      out = core.alarm(now, rng).out
    }
    expect(game(core)).toMatchObject({ phase: 'over', winner, endReason: 'timeout' })
    for (const to of [0, 1]) expect(rooms(out, to)[0].events).toContainEqual({ t: 'over', winner })
    expect(core.toJSON().deadline).toBeNull()
  })

  it('any legal action resets the counter', () => {
    const { core, rng } = started()
    const slow = game(core).current
    let now = T0
    const timeout = () => core.alarm((now += TURN_MS), rng)
    for (let i = 0; i < 4; i++) timeout() // two missed turns each
    expect(game(core).current).toBe(slow)
    core.handle(slow, endAttack(core), now + 1, rng)
    expect(core.toJSON().missed[slow]).toBe(0)
    timeout()
    expect(game(core).phase).not.toBe('over')
  })

  it('an illegal action does not reset the counter', () => {
    const { core, rng } = started()
    const slow = game(core).current
    core.alarm(T0 + TURN_MS, rng)
    core.handle(slow, endAttack(core), T0 + TURN_MS + 1, rng) // not their turn
    expect(core.toJSON().missed[slow]).toBe(1)
  })

  it('an action arriving after the deadline is stale even if the alarm is late', () => {
    const { core, rng } = started()
    const seat = game(core).current
    const out = core.handle(seat, endAttack(core), T0 + TURN_MS + 5, rng)
    expect(errors(out)).toEqual(['stale'])
    expect(game(core).current).not.toBe(seat)
    expect(rooms(out, 0)).toHaveLength(1)
    expect(rooms(out, 1)).toHaveLength(1)
  })
})

describe('expiry', () => {
  it('deletes an unstarted room after an hour', () => {
    const rng = seededRng(1)
    const core = RoomCore.create('ABC234', 'ukraine', T0)
    expect(core.nextAlarm()).toBe(T0 + EXPIRY_MS)
    expect(core.alarm(T0 + EXPIRY_MS - 1, rng).expired).toBe(false)
    expect(core.alarm(T0 + EXPIRY_MS, rng).expired).toBe(true)
    expect(core.expired(T0 + EXPIRY_MS)).toBe(true)
  })

  it('cleans up a finished match that nobody is connected to', () => {
    const { core, rng } = started()
    core.disconnect(0, T0)
    core.disconnect(1, T0)
    let now = T0
    while (game(core).phase !== 'over') core.alarm((now = core.nextAlarm()), rng)
    expect(core.nextAlarm()).toBe(now + EXPIRY_MS)
    expect(core.alarm(now + EXPIRY_MS, rng).expired).toBe(true)
  })

  it('a running match has no expiry, only the turn deadline', () => {
    const { core } = started()
    expect(core.expired(T0 + 10 * EXPIRY_MS)).toBe(false)
    expect(core.nextAlarm()).toBe(T0 + TURN_MS)
  })
})

describe('emotes and rematch', () => {
  it('relays emotes at most once a second per player', () => {
    const { core, rng } = started()
    const wow = { t: 'emote', emote: 'wow' } as const
    const sent = core.handle(0, wow, T0 + 10, rng)
    expect(sent).toEqual([0, 1].map((to) => ({ to, msg: { t: 'emote', from: 0, emote: 'wow' } })))
    expect(core.handle(0, wow, T0 + 1009, rng)).toEqual([])
    expect(core.handle(1, wow, T0 + 1009, rng)).toHaveLength(2)
    expect(core.handle(0, wow, T0 + 1010, rng)).toHaveLength(2)
  })

  it('refuses a rematch during the game', () => {
    const { core, rng } = started()
    expect(errors(core.handle(0, { t: 'rematch' }, T0 + 1, rng))).toEqual(['illegal'])
  })

  it('announces a repeated rematch request only once', () => {
    const { core, rng } = started()
    core.handle(0, { t: 'action', version: version(core), action: { t: 'resign' } }, T0 + 1, rng)
    expect(core.handle(0, { t: 'rematch' }, T0 + 2, rng)).toHaveLength(2)
    expect(core.handle(0, { t: 'rematch' }, T0 + 3, rng)).toEqual([])
  })

  it('starts a rematch when both ask, the other player first, with a newer version', () => {
    const { core, rng } = started()
    const firstBefore = game(core).first
    core.handle(0, { t: 'action', version: version(core), action: { t: 'resign' } }, T0 + 1, rng)
    const v = version(core)
    const one = core.handle(0, { t: 'rematch' }, T0 + 2, rng)
    expect(rooms(one, 1)[0].room).toMatchObject({ status: 'over', rematch: [true, false] })
    expect(version(core)).toBe(v)
    const two = core.handle(1, { t: 'rematch' }, T0 + 3, rng)
    expect(rooms(two, 0)[0].room).toMatchObject({ status: 'playing', rematch: [false, false], deadline: T0 + 3 + TURN_MS })
    expect(game(core).first).not.toBe(firstBefore)
    expect(version(core)).toBeGreaterThan(v)
    expect(core.expired(T0 + 10 * EXPIRY_MS)).toBe(false)
  })
})

describe('persistence and secrecy', () => {
  it('survives a JSON round trip mid-game', () => {
    const { core, rng } = started(3)
    for (let i = 0; i < 40; i++) {
      const s = game(core)
      core.handle(s.current, { t: 'action', version: version(core), action: randomAction(getMap('ukraine'), s, rng) }, T0 + i, rng)
    }
    const copy = RoomCore.fromJSON(JSON.parse(JSON.stringify(core.toJSON())))
    expect(copy.toJSON()).toEqual(core.toJSON())
    const s = game(core)
    const msg = { t: 'action', version: version(core), action: randomAction(getMap('ukraine'), s, seededRng(9)) } as const
    expect(copy.handle(s.current, msg, T0 + 50, seededRng(5))).toEqual(core.handle(s.current, msg, T0 + 50, seededRng(5)))
  })

  it('never sends tokens or opponent cards over 50 random games', () => {
    const map = getMap('ukraine')
    let draws = 0
    let hidden = 0
    for (let seed = 0; seed < 50; seed++) {
      const { core, rng } = started(seed)
      const check = (out: Out[]) => {
        const s = game(core)
        for (const { to, msg } of out) {
          const json = JSON.stringify(msg)
          expect(json).not.toContain('secret')
          expect(json).not.toContain('token')
          if (msg.t !== 'room') continue
          const view = msg.room.view!
          expect(view).not.toHaveProperty('hands')
          expect(view.you).toBe(to)
          expect(view.hand).toEqual(s.hands[to])
          if (s.current !== to) expect(view.drawChoice).toBeNull()
          for (const e of msg.events) {
            if (e.t !== 'draw') continue
            draws++
            if (e.player !== to) {
              hidden++
              expect(e.card).toBeNull()
            }
          }
        }
      }
      let now = T0
      for (let step = 0; step < 2000 && game(core).phase !== 'over'; step++) {
        const s = game(core)
        if (rng() < 0.02) check(core.alarm((now = core.nextAlarm()), rng).out)
        else check(core.handle(s.current, { t: 'action', version: version(core), action: randomAction(map, s, rng) }, ++now, rng))
      }
      expect(game(core).phase).toBe('over')
    }
    expect(draws).toBeGreaterThan(0)
    expect(hidden).toBe(draws / 2)
  })
})

describe('info', () => {
  it('tells a visitor the state, the map and the host, and nothing secret', () => {
    const core = RoomCore.create('ABC234', 'ukraine', T0)
    expect(core.info()).toEqual({ status: 'waiting', mapId: 'ukraine', host: null })
    core.join(TOKENS[0], ann, T0, seededRng(1))
    expect(core.info()).toEqual({ status: 'waiting', mapId: 'ukraine', host: ann })
    core.join(TOKENS[1], bob, T0, seededRng(1))
    expect(core.info()).toEqual({ status: 'playing', mapId: 'ukraine', host: ann })
  })
})

describe('maps', () => {
  const play = (mapId: MapId) => {
    const rng = seededRng(4)
    const core = RoomCore.create('ABC234', mapId, T0)
    core.join(TOKENS[0], ann, T0, rng)
    core.join(TOKENS[1], bob, T0, rng)
    return { core, rng }
  }

  it('lets a match on a replaced map go on after a deployment', () => {
    const { core, rng } = play('world')
    const later = RoomCore.fromJSON(JSON.parse(JSON.stringify(core.toJSON())))
    const { current } = later.toJSON().game!
    later.handle(current, { t: 'action', version: later.toJSON().version, action: { t: 'endAttack' } }, T0 + 1, rng)
    expect(later.toJSON()).toMatchObject({ mapId: 'world', game: { phase: 'maneuver' }, deadline: T0 + TURN_MS })
  })

  it('gives more time for a turn on the World', () => {
    expect(play('world2').core.toJSON().deadline).toBe(T0 + LARGE_MAP_TURN_MS)
    expect(play('europe2').core.toJSON().deadline).toBe(T0 + TURN_MS)
  })
})

describe('a room made to play with a friend', () => {
  it('reports its state with Telegram accounts, which players never see', () => {
    const rng = seededRng(1)
    const core = RoomCore.create('ABC234', 'ukraine', T0, true)
    expect(core.report()).toMatchObject({ code: 'ABC234', mapId: 'ukraine', status: 'waiting', players: [null, null], winner: null })
    core.join(TOKENS[0], ann, T0, rng, 777001)
    const { out } = core.join(TOKENS[1], bob, T0, rng)
    expect(core.report()).toMatchObject({ status: 'playing', players: [{ id: 777001, nick: 'Ann', online: true }, { id: null, nick: 'Bob' }] })
    expect(JSON.stringify(out)).not.toContain('777001')
    core.handle(0, { t: 'action', version: version(core), action: { t: 'resign' } }, T0 + 1, rng)
    expect(core.report()).toMatchObject({ status: 'over', winner: 1 })
  })

  it('gives one Telegram account one seat, whichever device it comes from', () => {
    const rng = seededRng(1)
    const core = RoomCore.create('ABC234', 'ukraine', T0, true)
    core.join(TOKENS[0], ann, T0, rng, 777001)
    expect(core.join('token-ann-computer', ann, T0 + 1, rng, 777001).seat).toBe(0)
    expect(core.info().status).toBe('waiting')
    expect(core.join(TOKENS[1], bob, T0 + 2, rng, 777002).seat).toBe(1)
    expect(core.info().status).toBe('playing')
  })

  it('is the only kind that reports', () => {
    expect(started().core.report()).toBeNull()
  })

  it('tells the inviter that the friend declined, until another call or the start', () => {
    const rng = seededRng(1)
    const core = RoomCore.create('ABC234', 'ukraine', T0, true)
    core.join(TOKENS[0], ann, T0, rng)
    expect(rooms(core.setDeclined('Bob', T0 + 1), 0)[0].room.declined).toBe('Bob')
    expect(rooms(core.setDeclined(null, T0 + 2), 0)[0].room.declined).toBeUndefined()
    core.setDeclined('Bob', T0 + 3)
    expect(rooms(core.join(TOKENS[1], bob, T0 + 4, rng).out, 0)[0].room.declined).toBeUndefined()
  })
})
