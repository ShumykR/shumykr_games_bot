/** A kind word for every cook at the end of the evening. */
import { resultFrom, type Shift } from './party'
import type { DishId } from './food'

/** So much of a deed is already worth a medal; `calm` is for whom nothing else is left. */
const WORTH = { seer: 2, fireman: 1, flood: 1, coal: 2, shaper: 5, knife: 10, salt: 4, sugar: 4, taster: 2, bin: 2, spy: 2 } as const
type Deed = keyof typeof WORTH
export type Medal = Deed | 'calm'

/** One for each cook, all different; the best fit is given first. What the computer has done for somebody does not count. */
export function medals(orders: readonly DishId[], done: readonly Shift[][], cooks: number): Medal[] {
  const did = Array.from({ length: cooks }, () => ({}) as Partial<Record<Deed, number>>)
  const add = (s: Shift | undefined, deed: Deed) => {
    if (s && !s.auto && did[s.cook]) did[s.cook][deed] = (did[s.cook][deed] ?? 0) + 1
  }
  done.forEach((shifts, dish) => {
    let [fill, base] = [false, false]
    for (const s of shifts) {
      if (s.guess === orders[dish]) add(s, 'seer')
      for (const a of s.acts) {
        if (a.k === 'put' && a.to === 'board') [fill, base] = [base, true]
        else if (a.k === 'pour' || (a.k === 'bin' && a.to === 'board')) [fill, base] = [false, false]
        if (a.k === 'cut') add(s, fill ? 'shaper' : 'knife')
        else if (a.k === 'salt' || a.k === 'sugar' || a.k === 'bin') add(s, a.k)
        else if (a.k === 'taste') add(s, 'taster')
        else if (a.k === 'cover') add(s, 'fireman')
      }
    }
    for (const slip of resultFrom(orders[dish], shifts).slips) {
      const deed = slip.k === 'odd' ? 'spy' : slip.k === 'burnt' ? 'coal' : slip.k === 'boil' ? 'flood' : null
      if (deed) add(shifts[slip.shift], deed)
    }
  })
  const given: Medal[] = did.map(() => 'calm')
  const all = did.flatMap((d, i) => (Object.keys(d) as Deed[]).map((deed) => ({ i, deed, fit: d[deed]! / WORTH[deed] })))
  for (const { i, deed } of all.sort((a, b) => b.fit - a.fit)) if (given[i] === 'calm' && !given.includes(deed)) given[i] = deed
  return given
}
