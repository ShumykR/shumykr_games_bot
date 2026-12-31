/** Evenings of the broken kitchen among computer cooks: how often does the order come through to the last one? */
import { seededRng } from '../../src/engine/testRng'
import { between, computerShift, dishAt, isThrough, newParty, resultOf, secondsAt } from '../../src/kitchen/party'

const arg = (name: string, otherwise: number) => (process.argv.includes(`--${name}`) ? Number(process.argv[process.argv.indexOf(`--${name}`) + 1]) : otherwise)
const evenings = arg('evenings', 400)
for (const cooks of [2, 3, 4, 6]) {
  let [through, dishes] = [0, 0]
  const right = [0, 0, 0, 0]
  const stars = [0, 0, 0, 0, 0, 0]
  const by: Record<string, [number, number, number]> = {}
  const slips: Record<string, number> = {}
  for (let seed = 1; seed <= evenings; seed++) {
    const rng = seededRng(seed)
    const p = newParty(cooks, rng)
    for (let n = 0; n < p.shifts; n++) {
      for (let c = 0; c < cooks; c++) {
        const dish = dishAt(p, c, n)
        const s = computerShift(p, dish, c, secondsAt(p, n), rng)
        p.done[dish].push(s)
        right[n] += +(!s.guess || s.guess === p.orders[dish])
      }
      between(p, n, rng)
    }
    p.orders.forEach((order, dish) => {
      const r = resultOf(p, dish)
      dishes++
      const ok = isThrough(r)
      through += +ok
      stars[r.stars]++
      const b = (by[order] ??= [0, 0, 0])
      b[0]++
      b[1] += +ok
      b[2] += r.stars
      for (const s of r.slips) slips[s.k] = (slips[s.k] ?? 0) + 1 / evenings / p.orders.length
    })
  }
  const pc = (n: number) => `${((100 * n) / dishes).toFixed(0)}%`
  console.log(`${cooks} cooks: the order comes through ${pc(through)}, right by shift ${right.map(pc).join(' ')}, stars 0-5 ${stars.map(pc).join(' ')}`)
  console.log('  ', Object.entries(by).map(([id, [n, ok, s]]) => `${id} ${((100 * ok) / n).toFixed(0)}% ${(s / n).toFixed(1)}*`).join(', '), '| slips', Object.entries(slips).map(([k, n]) => `${k} ${n.toFixed(2)}`).join(', '))
}
