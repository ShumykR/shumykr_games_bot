/** What the guest says, and where it all went wrong. */
import { dishOf, POTS, type DishId, type Food, type Pot } from './food'
import { apply, isBurnt, isCut, isReady, pass, type Done, type Kitchen, type Vessel } from './stove'

export type Note =
  | { k: 'empty' | 'dry' | 'wet' | 'bland' | 'salty' | 'sea' | 'sweet' | 'sour' | 'syrup' | 'burnt' | 'raw' | 'whole' | 'wrongPot' | 'fine' }
  | { k: 'odd' | 'missing'; food: Food }

function serve(v: Vessel, id: DishId, pot: Pot): { score: number; notes: Note[] } {
  const d = dishOf(id)
  if (!v.items.length) return { score: 0, notes: [{ k: 'empty' }] }
  const notes: Note[] = []
  const needs = Object.entries(d.need) as [Food, boolean][]
  let got = 0
  let [burnt, raw, whole] = [false, false, false]
  for (const [food, cut] of needs) {
    // Of several the best one counts.
    const all = v.items.filter((i) => i.food === food)
    if (!all.length) {
      notes.push({ k: 'missing', food })
      continue
    }
    got += Math.max(...all.map((i) => 0.5 + (cut && !isCut(i) ? 0 : 0.2) + (isReady(i) && !isBurnt(i) ? 0.3 : 0)))
    burnt ||= all.some(isBurnt)
    raw ||= all.some((i) => !isReady(i))
    whole ||= cut && all.every((i) => !isCut(i))
  }
  let score = (5 * got) / needs.length
  const odd = [...new Set(v.items.map((i) => i.food))].filter((food) => !(food in d.need))
  score -= odd.length * 0.9
  notes.unshift(...odd.map((food): Note => ({ k: 'odd', food })))
  if (v.items.length > 6) score -= 0.4
  const wrong = (is: boolean, k: Exclude<Note, { food: Food }>['k'], cost: number) => {
    if (!is) return
    score -= cost
    notes.push({ k })
  }
  wrong(pot !== d.pot, 'wrongPot', 1.5)
  wrong(burnt, 'burnt', 0)
  wrong(raw, 'raw', 0)
  wrong(!!d.water && !v.water, 'dry', 1.5)
  wrong(!d.water && !!v.water, 'wet', 1)
  wrong(!!d.salt && !v.salt, 'bland', 0.7)
  wrong(!d.salt && !!v.salt, 'salty', 0.9)
  wrong(!!d.salt && v.salt > 2, 'sea', 0.9)
  wrong(!!d.sugar && !v.sugar, 'sour', 0.7)
  wrong(!d.sugar && !!v.sugar, 'sweet', 0.9)
  wrong(!!d.sugar && v.sugar > 3, 'syrup', 0.6)
  wrong(whole, 'whole', 0)
  return { score, notes }
}
export interface Verdict { stars: number; notes: Note[]; pot: Pot }
/** The guest gets the better of the two pots. */
export function judge(k: Kitchen, id: DishId): Verdict {
  const all = POTS.map((pot) => ({ pot, ...serve(k[pot], id, pot) })).sort((a, b) => b.score - a.score)
  const { score, notes, pot } = all[0].score > 0 ? all[0] : (all.find((s) => k[s.pot].items.length) ?? all[0])
  return { stars: Math.max(0, Math.min(5, Math.round(score))), notes: notes.length ? notes : [{ k: 'fine' }], pot }
}

export type Slip = { shift: number; at: number } & ({ k: 'odd'; food: Food; act: number } | { k: 'salt' | 'sugar' | 'water' | 'bin' | 'wrongPot'; act: number } | { k: 'burnt'; food: Food; pot: Pot })
/** Every moment that has done harm to the dish, in order. */
export function slips(k: Kitchen, id: DishId, shifts: readonly { acts: readonly Done[]; seconds: number }[]): Slip[] {
  const d = dishOf(id)
  const out: Slip[] = []
  const known = new Set<object>()
  const char = (shift: number, at: number) => {
    for (const pot of POTS)
      for (const i of k[pot].items)
        if (isBurnt(i) && !known.has(i)) {
          known.add(i)
          out.push({ shift, at, k: 'burnt', food: i.food, pot })
        }
  }
  shifts.forEach(({ acts, seconds }, n) => {
    let now = 0
    const go = (to: number) => {
      // By small steps, to know when something has burnt.
      while (now < to) {
        const next = Math.min(to, now + 0.5)
        pass(k, now, next)
        now = next
        char(n, now)
      }
    }
    acts.forEach((a, act) => {
      go(Math.min(seconds, a.at))
      const food = a.k === 'put' && a.to !== 'board' ? a.food : a.k === 'pour' ? k.board?.food : undefined
      const held = a.k === 'bin' && a.to !== 'board' ? k[a.to].items.filter((i) => i.food in d.need && !isBurnt(i)).length : 0
      if (!apply(k, a)) return
      if (food && !(food in d.need)) out.push({ shift: n, at: now, k: 'odd', food, act })
      else if (food && 'to' in a && a.to !== d.pot) out.push({ shift: n, at: now, k: 'wrongPot', act })
      if ('to' in a && a.to === d.pot) {
        if (a.k === 'water' && !d.water && k.pan.water === 1) out.push({ shift: n, at: now, k: 'water', act })
        if (a.k === 'salt' && (d.salt ? k[a.to].salt === 3 : k[a.to].salt === 1)) out.push({ shift: n, at: now, k: 'salt', act })
        if (a.k === 'sugar' && (d.sugar ? k[a.to].sugar === 4 : k[a.to].sugar === 1)) out.push({ shift: n, at: now, k: 'sugar', act })
      }
      if (held) out.push({ shift: n, at: now, k: 'bin', act })
    })
    go(seconds)
  })
  return out
}
