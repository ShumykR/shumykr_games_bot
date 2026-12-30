// Entry of the bundled simulator of submarines: computer against computer.
import { parseArgs } from 'node:util'
import { seededRng } from '../../src/engine/testRng'
import { decide, type Level } from '../../src/sub/bot'
import { createGame, resolveTurn, viewFor, works } from '../../src/sub/rules'
import { SEA } from '../../src/sub/sea'
import { SYSTEMS } from '../../src/sub/types'

const { values } = parseArgs({ options: { games: { type: 'string', default: '400' }, a: { type: 'string', default: 'wolf' }, b: { type: 'string', default: 'wolf' }, seed: { type: 'string', default: '1' } } })
const games = Number(values.games)
const levels = [values.a, values.b] as Level[]
const turns: number[] = []
const won = [0, 0, 0] // the first, the second, a draw
const ready = { torpedo: 0, sonar: 0, silent: 0 }
let seen = 0
let surfaced = 0
let silent = 0
let shots = 0
for (let g = 0; g < games; g++) {
  const rng = seededRng(Number(values.seed) * 100003 + g)
  const place = () => SEA[Math.floor(rng() * SEA.length)]
  let state = createGame([place(), place()])
  while (!state.over && state.turn < 300) {
    for (const boat of state.boats) {
      seen++
      for (const s of SYSTEMS) if (works(boat, s)) ready[s]++
    }
    state = resolveTurn(state, [decide(viewFor(state, 0), levels[0], rng), decide(viewFor(state, 1), levels[1], rng)]).state
  }
  turns.push(state.turn)
  won[state.over ? (state.over.winner ?? 2) : 2]++
  shots += state.shots.length
  for (const boat of state.boats) {
    surfaced += boat.heard.filter((h) => h.t === 'surface').length
    silent += boat.heard.filter((h) => h.t === 'silent').length
  }
}
turns.sort((a, b) => a - b)
const at = (share: number) => turns[Math.min(games - 1, Math.floor(games * share))]
const percent = (n: number, of = games) => `${Math.round((n / of) * 100)}%`
console.log(`${levels.join(' against ')}, ${games} games`)
console.log(`turns: ${at(0.1)} / ${at(0.5)} / ${at(0.9)} (10%, half, 90%), longest ${turns.at(-1)}`)
console.log(`won: ${percent(won[0])} / ${percent(won[1])}, draws ${percent(won[2])}`)
console.log(`per game: shots ${(shots / games).toFixed(1)}, surfaced ${(surfaced / games).toFixed(1)}, silent runs ${(silent / games).toFixed(1)}`)
console.log(`in order: ${SYSTEMS.map((s) => `${s} ${percent(ready[s], seen)}`).join(', ')}`)
