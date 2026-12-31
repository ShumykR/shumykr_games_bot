import { expect, it } from 'vitest'
import { seededRng } from '../engine/testRng'
import { help } from './helper'
import { Teller, withNews } from './news'
import { Pilot } from './pilot'
import { newRide, paceFor, TICK, tick, type Ride } from './ride'

it('gives the same ride to those who only hear the news, and is short', () => {
  for (const seed of [1, 2, 3]) {
    const rng = seededRng(seed)
    const r = newRide(3, 0, rng, paceFor(3))
    const teller = new Teller()
    teller.told(r)
    const theirs: Ride = JSON.parse(JSON.stringify(r))
    const pilots = [0, 1, 2].map((i) => new Pilot(i, 0.6))
    let [letters, ticks, events, heard] = [0, 0, 0, 0]
    while (r.phase !== 'won' && r.phase !== 'lost') {
      for (const p of pilots) p.play(r, TICK, rng)
      tick(r, rng, help)
      events += r.events.length
      const wire = JSON.stringify(teller.news(r))
      r.events = []
      letters += wire.length
      ticks++
      const news = JSON.parse(wire)
      heard += news.events?.length ?? 0
      withNews(theirs, news)
      expect(theirs).toEqual(JSON.parse(JSON.stringify(r)))
    }
    expect(heard).toBe(events)
    expect(letters / ticks).toBeLessThan(700)
  }
})
