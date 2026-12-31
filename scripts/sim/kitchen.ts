/** Evenings of the broken kitchen among computer cooks: how often does the order come through to the last one? */
import { seededRng } from '../../src/engine/testRng'
import { cook, noteFor, seen, suppose } from '../../src/kitchen/cook'
import { dishAt, kitchenOf, newParty, resultOf, secondsOf } from '../../src/kitchen/party'

const arg = (name: string, otherwise: number) => (process.argv.includes(`--${name}`) ? Number(process.argv[process.argv.indexOf(`--${name}`) + 1]) : otherwise)
const evenings = arg('evenings', 400)
for (const cooks of [3, 4, 6]) {
  let [through, dishes] = [0, 0]
  const right = [0, 0, 0, 0]
  const stars = [0, 0, 0, 0, 0, 0]
  const by: Record<string, [number, number, number]> = {}
  const slips: Record<string, number> = {}
  for (let seed = 1; seed <= evenings; seed++) {
    const rng = seededRng(seed)
    const p = newParty(cooks, rng)
    for (let n = 0; n < p.shifts; n++)
      for (let c = 0; c < cooks; c++) {
        const dish = dishAt(p, c, n)
        const k = kitchenOf(p, dish)
        const id = n ? suppose(seen(k), p.done[dish][n - 1].note, rng) : p.orders[dish]
        const acts = cook(k, id, secondsOf(n), rng)
        p.done[dish].push({ cook: c, acts, seconds: secondsOf(n), note: [], ...(n ? { guess: id } : {}) })
        p.done[dish][n].note = noteFor(id, kitchenOf(p, dish), rng)
        right[n] += +(id === p.orders[dish])
      }
    p.orders.forEach((order, dish) => {
      const r = resultOf(p, dish)
      dishes++
      const ok = p.done[dish][p.shifts - 1].guess === order
      through += +ok
      stars[r.stars]++
      const b = (by[order] ??= [0, 0, 0])
      b[0]++
      b[1] += +ok
      b[2] += r.stars
      for (const s of r.slips) slips[s.k] = (slips[s.k] ?? 0) + 1 / evenings / cooks
    })
  }
  const pc = (n: number) => `${((100 * n) / dishes).toFixed(0)}%`
  console.log(`${cooks} cooks: the order comes through ${pc(through)}, right by shift ${right.map(pc).join(' ')}, stars 0-5 ${stars.map(pc).join(' ')}`)
  console.log('  ', Object.entries(by).map(([id, [n, ok, s]]) => `${id} ${((100 * ok) / n).toFixed(0)}% ${(s / n).toFixed(1)}*`).join(', '), '| slips', Object.entries(slips).map(([k, n]) => `${k} ${n.toFixed(2)}`).join(', '))
}
