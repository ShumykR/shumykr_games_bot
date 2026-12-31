import { describe, expect, it } from 'vitest'
import { seededRng } from '../engine/testRng'
import { dancing, habitOf, lead, likesOf, newsFor, resultsOf, ring, RING_S, withNews, beat, BEAT, BELL_S, ERRANDS, expose, go, GUESTS, LAST_S, MARK_S, newFair, pointsOf, RAIN_S, REACH, REST_S, ROUND_S, RUN, STAND_S, viewFor, WALK, type Fair } from './fair'
import { dances, endOf, GATE, openSpot, placeAt, placeOf, targetOf, whereIs, type Point } from './field'
import { Rival } from './rival'

const rng = seededRng(11)
const pass = (f: Fair, seconds: number) => {
  for (let i = 0; i < seconds / BEAT; i++) beat(f, rng)
}
const at = (f: Fair, guest: number) => whereIs(f.guests[guest].leg, f.t).p
const put = (f: Fair, guest: number, p: Point) => (f.guests[guest].leg = { way: [p], at: f.t, speed: WALK })
/** Walks to the place of an errand and does it. */
function run(f: Fair, seat: number, i: number): void {
  const s = f.seats[seat]
  const place = placeOf(s.errands[i].place)
  go(f, seat, [place.x, place.y], false, rng)
  while (!s.errands[i].done && !f.over) beat(f, rng)
}

describe('a round of the crowd', () => {
  it('begins with forty guests, some of them players with errands of their own', () => {
    const f = newFair(4, rng)
    expect(f.guests).toHaveLength(GUESTS)
    expect(new Set(f.seats.map((s) => s.guest)).size).toBe(4)
    for (const s of f.seats) expect(new Set(s.errands.map((e) => e.place)).size).toBe(ERRANDS)
  })

  it('rings the bell some time after an errand, and does not say whose it was', () => {
    const f = newFair(2, rng)
    // Nobody begins right at the place of an errand.
    for (const s of f.seats) put(f, s.guest, [10, 6])
    run(f, 0, 0)
    const did = f.t
    expect(f.events.filter((e) => e.k === 'bell')).toEqual([])
    pass(f, BELL_S[1] + BEAT)
    const [bell] = f.events.filter((e) => e.k === 'bell')
    expect(Object.keys(bell).sort()).toEqual(['k', 'place', 't'])
    expect(bell).toMatchObject({ place: f.seats[0].errands[0].place })
    expect(bell.t - did).toBeGreaterThanOrEqual(BELL_S[0])
  })

  it('counts only an errand at which one has stood long enough', () => {
    const f = newFair(2, rng)
    const s = f.seats[0]
    const place = placeOf(s.errands[0].place)
    put(f, s.guest, [place.x, place.y + place.r + 1])
    pass(f, STAND_S - 0.5)
    go(f, 0, [place.x, place.y + place.r + 9], false, rng)
    pass(f, 4)
    expect(s.errands[0].done).toBe(false)
  })

  it('lets out through the gate only those who have done everything', () => {
    const f = newFair(3, rng)
    const s = f.seats[0]
    put(f, s.guest, [0, -37])
    go(f, 0, GATE, false, rng)
    pass(f, 3)
    expect(s.end).toBeUndefined()
    for (const e of s.errands) e.done = true
    pass(f, 1)
    expect(s).toMatchObject({ end: 'left', order: 0 })
    expect(expose(f, 1, s.guest), 'too late').toBe(false)
    expect(pointsOf(s)).toBe(ERRANDS + 3)
  })

  it('exposes a player nearby', () => {
    const f = newFair(3, rng)
    const [me, foe] = f.seats
    put(f, me.guest, [-10, 15])
    put(f, foe.guest, [-10, 15 + REACH + 1])
    expect(expose(f, 0, foe.guest), 'too far').toBe(false)
    put(f, foe.guest, [-10, 20])
    expect(expose(f, 0, foe.guest)).toBe(true)
    expect(foe.end).toBe('out')
    expect(pointsOf(me)).toBe(2)
    expect(viewFor(f, 2).out).toEqual([1])
  })

  it('punishes a mistake: everybody looks, and one has to wait', () => {
    const f = newFair(3, rng)
    const me = f.seats[0]
    const other = f.guests.findIndex((_, i) => f.seats.every((s) => s.guest !== i))
    put(f, me.guest, [-10, 15])
    put(f, other, [-10, 20])
    expect(expose(f, 0, other)).toBe(true)
    expect(f.guests[other].gone).toBeUndefined()
    expect(viewFor(f, 1).guests[me.guest].marked).toBe(f.t + MARK_S)
    const foe = f.seats[1].guest
    put(f, foe, at(f, me.guest))
    expect(expose(f, 0, foe), 'not yet').toBe(false)
    pass(f, REST_S)
    put(f, foe, at(f, me.guest))
    expect(expose(f, 0, foe)).toBe(true)
  })

  it('closes in time, and soon after one player is left', () => {
    const f = newFair(2, rng)
    f.guests.forEach((_, i) => (f.minds[i].until = Infinity))
    pass(f, ROUND_S + 5)
    expect(f).toMatchObject({ over: true, t: ROUND_S })
    const g = newFair(2, rng)
    put(g, g.seats[0].guest, [-10, 15])
    put(g, g.seats[1].guest, [-10, 17])
    expose(g, 0, g.seats[1].guest)
    pass(g, ROUND_S)
    expect(g.t).toBe(LAST_S)
  })

  it('sends all the guests under the roofs when it rains', () => {
    const f = newFair(1, rng)
    f.rain = 3
    pass(f, 3 + RAIN_S - 0.5)
    const guests = f.guests.filter((_, i) => i !== f.seats[0].guest)
    const dry = guests.filter((g) => placeAt(whereIs(g.leg, f.t).p)?.roof)
    expect(dry.length).toBeGreaterThan(guests.length * 0.9)
    expect(guests.some((g) => g.leg.speed === RUN)).toBe(true)
  })

  it('sets everybody off on the common beat', () => {
    const f = newFair(3, rng)
    for (let i = 0; i < 100; i++) {
      go(f, i % 3, openSpot(rng), i % 2 === 0, rng)
      beat(f, rng)
      for (const g of f.guests) expect(g.leg.at % BEAT).toBe(0)
    }
  })
})

describe('what a player is told', () => {
  it('has nothing by which a player differs from a guest', () => {
    const f = newFair(4, rng)
    const rivals = f.seats.map(() => new Rival(rng))
    const keys = new Set<string>()
    while (!f.over) {
      beat(f, rng)
      rivals.forEach((r, i) => {
        const { go: to } = r.play(viewFor(f, i), rng)
        if (to) go(f, i, to.to, to.run, rng)
      })
      const v = viewFor(f, 0)
      v.guests.forEach((g, i) => {
        expect(Object.keys(g.leg).sort()).toEqual(['at', 'speed', 'way'])
        if (g.gone === undefined) keys.add(Object.keys(g).sort().join())
        expect([WALK, RUN], `guest ${i}`).toContain(g.leg.speed)
      })
      expect(Object.keys(v).sort()).toEqual(['closes', 'dance', 'events', 'guests', 'here', 'me', 'out', 'over', 't', 'wet'])
      expect(Object.keys(v.me).sort()).toEqual(['end', 'errands', 'guest', 'rest', 'since'])
    }
    expect([...keys]).toEqual(['coat,hat,leg'])
  })

  it('cannot tell from how long they stand and where who is a player of the computer', () => {
    // At the places, players and guests stand for much the same time.
    const stood = { players: [] as number[], guests: [] as number[] }
    for (let seed = 1; seed <= 12; seed++) {
      const lot = seededRng(seed)
      const f = newFair(4, lot)
      f.rain = Infinity
      delete f.dance
      const rivals = f.seats.map(() => new Rival(lot))
      const before = f.guests.map((g) => g.leg)
      while (!f.over) {
        beat(f, lot)
        rivals.forEach((r, i) => {
          const { go: to } = r.play(viewFor(f, i), lot)
          if (to) go(f, i, to.to, to.run, lot)
        })
        f.guests.forEach((g, i) => {
          if (g.leg === before[i]) return
          if (placeAt(targetOf(before[i])) && g.leg.at > endOf(before[i])) stood[f.seats.some((s) => s.guest === i) ? 'players' : 'guests'].push(g.leg.at - endOf(before[i]))
          before[i] = g.leg
        })
      }
    }
    const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length
    expect(Math.abs(mean(stood.players) - mean(stood.guests))).toBeLessThan(1.2)
  })
})

describe('the rivals', () => {
  it('make mistakes, but not only mistakes, and find the time', () => {
    let [missed, found, errands] = [0, 0, 0]
    for (let seed = 1; seed <= 40; seed++) {
      const lot = seededRng(seed)
      const f = newFair(4, lot)
      const rivals = f.seats.map(() => new Rival(lot))
      while (!f.over) {
        beat(f, lot)
        rivals.forEach((r, i) => {
          const move = r.play(viewFor(f, i, f.t - 2 * BEAT), lot)
          if (move.go) go(f, i, move.go.to, move.go.run, lot)
          if (move.expose !== undefined) expose(f, i, move.expose)
        })
      }
      for (const s of f.seats) [missed, found, errands] = [missed + s.missed, found + s.found.length, errands + s.errands.filter((e) => e.done).length]
    }
    const wrong = missed / (missed + found)
    expect(wrong).toBeGreaterThan(0.33)
    expect(wrong).toBeLessThan(0.67)
    expect(errands / 160).toBeGreaterThan(2.6)
  })
})

describe('what the rounds before leave', () => {
  const walked = () => {
    const f = newFair(1, seededRng(4))
    const s = f.seats[0]
    put(f, s.guest, [10, 6])
    for (const id of ['well', 'honey', 'music'] as const) {
      go(f, 0, [placeOf(id).x, placeOf(id).y], false, rng)
      while (f.t < 1 || s.want || f.t < endOf(f.guests[s.guest].leg) + 5) beat(f, rng)
    }
    go(f, 0, GATE, false, rng)
    pass(f, 1)
    return habitOf(s)
  }

  it('remembers where a player went and how long they stood, but not the gate', () => {
    const habit = walked()
    expect(habit.map((h) => h.to)).toEqual(['well', 'honey', 'music'])
    for (const h of habit) expect(h.stay).toBeGreaterThan(4)
  })

  it('lets a third of the guests walk so, and never a player', () => {
    const f = newFair(4, seededRng(9), [walked()])
    const likes = likesOf(f)
    expect(likes).toHaveLength(13)
    for (const [guest] of likes) expect(f.seats.some((s) => s.guest === guest)).toBe(false)
    f.rain = 1e9
    delete f.dance
    const been = new Set<string>()
    for (let i = 0; i < 240; i++) {
      beat(f, rng)
      const at = placeAt(targetOf(f.guests[likes[0][0]].leg))
      if (i > 80 && at) been.add(at.id)
    }
    expect([...been].sort()).toEqual(['honey', 'music', 'well'])
  })

  it('calls most guests to the fiddler for a dance', () => {
    const f = newFair(3, seededRng(2))
    Object.assign(f, { rain: 1e9, dance: 5 })
    pass(f, 16)
    expect(dancing(f)).toBe(true)
    expect(f.guests.filter((g) => dances(targetOf(g.leg))).length).toBeGreaterThan(24)
    pass(f, 3)
    expect(f.events.map((e) => e.k).filter((k) => k === 'dance' || k === 'still')).toEqual(['dance', 'still'])
  })
})

describe('whoever has been exposed', () => {
  it('rings a false bell that is told as any other, and not too often', () => {
    const f = newFair(3, rng)
    expect(ring(f, 1, 'well')).toBe(false)
    put(f, f.seats[0].guest, [0, 10])
    put(f, f.seats[1].guest, [1, 10])
    expose(f, 0, f.seats[1].guest)
    expect(ring(f, 1, 'well')).toBe(false) // it would be clear whose it is
    pass(f, 4)
    f.bells = []
    f.events = []
    expect(ring(f, 1, 'fate')).toBe(true)
    expect(ring(f, 1, 'fate')).toBe(false)
    pass(f, 1)
    expect(f.events).toEqual([{ t: expect.any(Number), k: 'bell', place: 'fate' }])
    pass(f, RING_S)
    expect(ring(f, 1, 'pots')).toBe(true)
    expect(resultsOf(f)[1].rung).toBe(2)
  })
})

describe('the news of a beat', () => {
  it('make the same view as the whole would, and are much shorter', () => {
    const f = newFair(4, seededRng(8))
    let known = viewFor(f, 2)
    const all = JSON.stringify(known).length
    let sent = 0
    for (let i = 0; i < 300; i++) {
      beat(f, rng)
      if (i % 9 === 0) go(f, 2, openSpot(rng), false, rng)
      const news = JSON.stringify(newsFor(known, viewFor(f, 2)))
      sent += news.length
      known = withNews(known, JSON.parse(news))
      expect(known).toEqual(JSON.parse(JSON.stringify(viewFor(f, 2))))
    }
    expect(sent / 300).toBeLessThan(all / 8)
  })

  it('do not tell that the computer leads a guest whose player is gone', () => {
    const f = newFair(3, seededRng(8))
    const before = viewFor(f, 0)
    lead(f, 1, true, rng)
    expect(viewFor(f, 0)).toEqual(before)
    pass(f, 25)
    // It walks on by itself.
    expect(f.seats[1].walks.length).toBeGreaterThan(1)
    expect(Object.keys(viewFor(f, 0).guests[f.seats[1].guest]).sort()).toEqual(['coat', 'hat', 'leg'])
  })
})
