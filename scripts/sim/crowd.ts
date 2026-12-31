/** Rounds of the crowd between computer players: do guests hide them, and do they have the time? */
import { beat, BEAT, expose, go, newFair, pointsOf, viewFor, type Fair } from '../../src/crowd/fair'
import { NERVE, Rival } from '../../src/crowd/rival'
import { seededRng } from '../../src/engine/testRng'

const arg = (name: string, otherwise: number) => Number(process.argv[process.argv.indexOf(`--${name}`) + 1]) || otherwise
const rounds = arg('rounds', 200)
const players = arg('players', 4)
const nerve = arg('nerve', NERVE)
let [missed, found, errands, left, out, time, first] = [0, 0, 0, 0, 0, 0, 0]
const started = performance.now()
for (let seed = 1; seed <= rounds; seed++) {
  const rng = seededRng(seed)
  const fair: Fair = newFair(players, rng)
  const rivals = fair.seats.map(() => new Rival(rng, nerve))
  while (!fair.over) {
    beat(fair, rng)
    rivals.forEach((r, i) => {
      const move = r.play(viewFor(fair, i, fair.t - 2 * BEAT), rng)
      if (move.go) go(fair, i, move.go.to, move.go.run, rng)
      if (move.expose !== undefined) expose(fair, i, move.expose)
    })
  }
  time += fair.t
  for (const s of fair.seats) {
    missed += s.missed
    found += s.found.length
    errands += s.errands.filter((e) => e.done).length
    left += +(s.end === 'left')
    out += +(s.end === 'out')
  }
  first += Math.max(...fair.seats.map(pointsOf))
}
const all = rounds * players
console.log(`${players} players, ${rounds} rounds, ${((performance.now() - started) / rounds).toFixed(1)} ms each`)
console.log(`a round lasts ${(time / rounds).toFixed(0)} s, the winner has ${(first / rounds).toFixed(1)} points`)
console.log(`errands ${(errands / all).toFixed(2)}, left by the gate ${((100 * left) / all).toFixed(0)}%, exposed ${((100 * out) / all).toFixed(0)}%`)
console.log(`accusations ${((missed + found) / rounds).toFixed(1)} a round, wrong ${((100 * missed) / (missed + found)).toFixed(0)}%`)
