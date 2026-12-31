/** Rides of the railway: people who play by touches, with a helper or without. Do they arrive, and is there work for all? */
import { seededRng } from '../../src/engine/testRng'
import { help } from '../../src/rail/helper'
import { Pilot } from '../../src/rail/pilot'
import { ROADS, type TownId } from '../../src/rail/field'
import { newRide, paceFor, TICK, tick, leadOf } from '../../src/rail/ride'

const arg = (name: string, otherwise: number) => (process.argv.includes(`--${name}`) ? Number(process.argv[process.argv.indexOf(`--${name}`) + 1]) : otherwise)
const rides = arg('rides', 40)
const players = arg('players', 1)
const bots = arg('bots', players < 3 ? 1 : 0)
console.log(`${players} players, ${bots} helpers, ${rides} rides`)
for (const slow of [0.3, 0.8, 1.5, 2.5]) {
  const done = [0, 0, 0, 0]
  const [ends, visits] = [{} as Record<string, number>, {} as Record<string, number>]
  let [parcels, swept] = [0, 0]
  let [time, idle, crashes, laid, near, petted] = [0, 0, 0, 0, 0, 0]
  for (let seed = 1; seed <= rides; seed++) {
    const rng = seededRng(seed)
    const r = newRide(players, bots, rng, arg('haste', 1) * paceFor(players), ROADS.lviv[seed % 2] as TownId)
    const pilots = Array.from({ length: players }, (_, i) => new Pilot(i, slow))
    let ticks = 0
    let least = 99
    while (r.phase !== 'won' && r.phase !== 'lost' && ticks++ < 12_000) {
      pilots.forEach((p) => p.play(r, TICK, rng))
      tick(r, rng, help)
      idle += r.units.filter((u) => !u.jobs.length).length / r.units.length
      if (!r.linked && r.t > r.waits) least = Math.min(least, leadOf(r))
      petted += +r.events.some((e) => e.k === 'bye')
      for (const e of r.events) {
        if (['hum', 'baa', 'munch', 'flick', 'meow'].includes(e.k)) visits[e.k] = (visits[e.k] ?? 0) + 1
        if (e.k === 'swept') swept += e.n
      }
      r.events = []
    }
    if (process.argv.includes('--why') && r.phase !== 'won') console.log(seed, r.phase, `leg ${r.leg}`, r.t.toFixed(0), JSON.stringify({ end: r.track.at(-1), gate: r.pre[0], stock: r.stock, cat: r.cat, me: r.units[0] }))
    done[r.phase === 'won' ? 3 : r.leg]++
    if (r.phase !== 'won') ends[r.towns[r.leg]] = (ends[r.towns[r.leg]] ?? 0) + 1
    parcels += r.parcels ?? 0
    time += r.t
    crashes += r.crashes
    laid += r.laid
    near += least
  }
  const pc = (n: number) => `${((100 * n) / rides).toFixed(0)}%`
  console.log(`thinks ${slow} s: arrive ${pc(done[3])}, past the first town ${pc(rides - done[0])}, the second ${pc(done[2] + done[3])}, ${(time / rides).toFixed(0)} s, falls ${(crashes / rides).toFixed(2)}, rails ${(laid / rides).toFixed(0)}, idle ${((100 * idle * TICK) / time).toFixed(0)}%, least lead ${(near / rides).toFixed(1)}, cats gone ${pc(petted)}, parcels ${(parcels / rides).toFixed(1)}, swept ${(swept / rides).toFixed(1)}, lost at ${JSON.stringify(ends)}, visits ${JSON.stringify(visits)}`)
}
