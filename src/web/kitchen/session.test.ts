import { expect, it } from 'vitest'
import { seededRng } from '../../engine/testRng'
import { LocalKitchen, ME } from './session'

it('an evening goes through three kitchens to a show of three dishes', () => {
  const g = new LocalKitchen(seededRng(4))
  expect(g.order).toBe(g.party.orders[0])
  const dishes: number[] = []
  while (g.n < g.party.shifts) {
    dishes.push(g.dish)
    if (g.n) {
      expect(g.order).toBeNull()
      expect(g.before).not.toBe(ME)
      expect(g.note.length).toBeGreaterThan(0)
    }
    g.end([{ k: 'put', food: 'onion', to: 'pot', at: 2 }], 5, ['ask'], g.n ? g.options(g.kitchen())[0] : undefined)
  }
  expect([...dishes].sort()).toEqual([0, 1, 2])
  const results = g.results()
  expect(results.map((r) => r.shifts.length)).toEqual([3, 3, 3])
  expect(results.every((r) => r.shifts[2].guess)).toBe(true)
  // What you have thrown in lies in every dish.
  expect(results.every((r) => r.kitchen.pot.items.some((i) => i.food === 'onion') || r.shifts.some((s) => s.acts.some((a) => a.k === 'bin')))).toBe(true)
})
