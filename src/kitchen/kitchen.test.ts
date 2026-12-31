import { describe, expect, it } from 'vitest'
import { seededRng } from '../engine/testRng'
import { choices, seen, SIGNS } from './cook'
import { DISH_IDS, dishOf, FOODS, OLD_DISHES, OLD_FOODS, type DishId, type Food } from './food'
import { judge, slips } from './judge'
import { medals } from './medals'
import { APPRENTICE, between, computerShift, dishAt, isFirst, isLast, kitchenOf, newParty, resultOf, secondsAt } from './party'
import { apply, ASHES_S, BOIL_S, can, flares, foams, isBurnt, isReady, LOOK_S, MOST, newKitchen, shift, taste, wait, type Act, type Done } from './stove'

/** All of the recipe, as a careful cook would do it: `at` grows by a second an act. */
function recipe(id: DishId): Done[] {
  const d = dishOf(id)
  const acts: Act[] = []
  for (const [food, cut] of Object.entries(d.need) as [Food, boolean][]) {
    if (d.roll?.includes(food)) {
      if (food === d.roll[0]) acts.push(...d.roll.map((f): Act => ({ k: 'put', food: f, to: 'board' })), { k: 'cut' }, { k: 'cut' }, { k: 'cut' }, { k: 'pour', to: d.pot })
    } else if (!cut) acts.push({ k: 'put', food, to: d.pot })
    else acts.push({ k: 'put', food, to: 'board' }, { k: 'cut' }, { k: 'cut' }, { k: 'cut' }, { k: 'pour', to: d.pot })
  }
  if (d.water) acts.push({ k: 'water', to: d.pot })
  if (d.salt) acts.push({ k: 'salt', to: d.pot })
  if (d.sugar) acts.push({ k: 'sugar', to: d.pot })
  const all: Act[] = [...acts, { k: 'fire', to: d.pot }]
  const done: Done[] = all.map((a, i) => ({ ...a, at: i + 1 }))
  return [...done, { k: 'fire', to: d.pot, at: all.length + 16 }]
}

describe('the stove', () => {
  it('cooks what is on the fire, burns it only without water', () => {
    const k = shift(newKitchen(), [{ k: 'put', food: 'berry', to: 'pan', at: 4 }, { k: 'fire', to: 'pan', at: 5 }], 18)
    expect(isReady(k.pan.items[0])).toBe(false)
    shift(k, [], LOOK_S + 2)
    expect([isReady(k.pan.items[0]), isBurnt(k.pan.items[0])]).toEqual([true, false])
    shift(k, [], LOOK_S + 20)
    expect(isBurnt(k.pan.items[0])).toBe(true)
    const wet = shift(newKitchen(), [{ k: 'water', to: 'pot', at: 1 }, { k: 'put', food: 'berry', to: 'pot', at: 2 }, { k: 'fire', to: 'pot', at: 3 }], 300)
    expect([isReady(wet.pot.items[0]), isBurnt(wet.pot.items[0])]).toEqual([true, false])
  })
  it('stands still while the cook looks round', () => {
    const k = newKitchen()
    apply(k, { k: 'fire', to: 'pan' })
    apply(k, { k: 'put', food: 'meat', to: 'pan' })
    expect(shift(k, [], LOOK_S).pan.items[0].heat).toBe(0)
  })
  it('refuses what cannot be done and leaves it out of a list', () => {
    const k = newKitchen()
    expect([can(k, { k: 'cut' }), can(k, { k: 'pour', to: 'pot' }), can(k, { k: 'taste', to: 'pot' }), can(k, { k: 'bin', to: 'board' })]).toEqual([false, false, false, false])
    apply(k, { k: 'put', food: 'egg', to: 'board' })
    expect([can(k, { k: 'cut' }), can(k, { k: 'put', food: 'fish', to: 'board' })]).toEqual([false, false])
    for (let i = 0; i < 20; i++) apply(k, { k: 'put', food: 'egg', to: 'pan' })
    expect(k.pan.items).toHaveLength(MOST)
    expect(shift(newKitchen(), [{ k: 'cut', at: 1 }, { k: 'put', food: 'beet', to: 'board', at: 99 }], 10).board?.food).toBe('beet')
  })
  it('gives the same kitchen for the same list, whatever steps it is counted in', () => {
    const acts = recipe('borsch')
    expect(shift(newKitchen(), acts, 60)).toEqual(shift(newKitchen(), structuredClone(acts), 60))
  })
  it('tells by the spoon what the eye does not see', () => {
    const k = newKitchen()
    apply(k, { k: 'water', to: 'pot' })
    expect(taste(k.pot)).toEqual(['nothing'])
    apply(k, { k: 'salt', to: 'pot' })
    expect(taste(k.pot)).toEqual(['salty'])
    apply(k, { k: 'salt', to: 'pot' })
    apply(k, { k: 'salt', to: 'pot' })
    expect(taste(k.pot)).toEqual(['sea'])
    apply(k, { k: 'sugar', to: 'pot' })
    expect(taste(k.pot)).toEqual(['both'])
    expect(seen(k).pot).toMatchObject({ salt: 0, sugar: 0, water: 1 })
  })
})

describe('trouble on the stove', () => {
  const full = () => {
    const k = newKitchen()
    for (const a of [{ k: 'put', food: 'beet', to: 'pot' }, { k: 'water', to: 'pot' }, { k: 'water', to: 'pot' }, { k: 'water', to: 'pot' }, { k: 'fire', to: 'pot' }] as Act[]) apply(k, a)
    return k
  }
  const meat = () => {
    const k = newKitchen()
    for (const a of [{ k: 'put', food: 'meat', to: 'pan' }, { k: 'fire', to: 'pan' }] as Act[]) apply(k, a)
    wait(k, 34)
    apply(k, { k: 'put', food: 'egg', to: 'pan' })
    return k
  }
  it('a full pot runs over, puts its fire out and says so before', () => {
    const k = full()
    wait(k, BOIL_S - 1)
    expect([foams(k.pot), k.pot.on, k.pot.water]).toEqual([true, true, 3])
    wait(k, 30)
    expect([foams(k.pot), k.pot.on, k.pot.water]).toEqual([false, false, 2])
    expect(k.pot.items[0].heat).toBeCloseTo(BOIL_S)
    const calm = full()
    wait(calm, 10)
    apply(calm, { k: 'fire', to: 'pot' })
    expect(calm.pot.boil).toBe(0)
  })
  it('a forgotten pan flares up; the lid saves the rest, water does not', () => {
    const lid = meat()
    expect(can(lid, { k: 'cover' })).toBe(false)
    wait(lid, 4)
    expect(flares(lid.pan)).toBe(true)
    // It burns by itself now.
    apply(lid, { k: 'fire', to: 'pan' })
    expect(flares(lid.pan)).toBe(true)
    expect(apply(lid, { k: 'cover' })).toBe(true)
    wait(lid, 60)
    expect([lid.pan.on, isBurnt(lid.pan.items[1])]).toEqual([false, false])
    const wet = meat()
    wait(wet, 4)
    apply(wet, { k: 'water', to: 'pan' })
    expect([flares(wet.pan), isBurnt(wet.pan.items[1])]).toEqual([false, true])
    const late = meat()
    wait(late, ASHES_S + 1)
    expect([late.pan.on, flares(late.pan), isBurnt(late.pan.items[1])]).toEqual([false, false, true])
    const intime = meat()
    wait(intime, 2)
    apply(intime, { k: 'fire', to: 'pan' })
    wait(intime, 60)
    expect(isBurnt(intime.pan.items[1])).toBe(false)
  })
  it('comes at the same moment in whatever steps the time goes by', () => {
    for (const make of [full, meat]) {
      const [once, often] = [make(), make()]
      wait(once, 14.3)
      for (let i = 0; i < 1430; i++) wait(often, 0.01)
      for (const pot of ['pot', 'pan'] as const) {
        expect(often[pot].on).toBe(once[pot].on)
        expect(often[pot].water).toBe(once[pot].water)
        once[pot].items.forEach((i, n) => expect(often[pot].items[n].heat).toBeCloseTo(i.heat, 1))
      }
    }
  })
  it('batter burns, milk does not', () => {
    const k = newKitchen()
    for (const a of [{ k: 'put', food: 'milk', to: 'pot' }, { k: 'put', food: 'milk', to: 'pan' }, { k: 'put', food: 'flour', to: 'pan' }, { k: 'fire', to: 'pot' }, { k: 'fire', to: 'pan' }] as Act[]) apply(k, a)
    wait(k, 36)
    expect([k.pot, k.pan].map((v) => v.items.some(isBurnt))).toEqual([false, true])
  })
})

describe('the board', () => {
  it('wraps one thing in dough or in a whole cabbage, and nothing in what is cut', () => {
    const k = newKitchen()
    apply(k, { k: 'put', food: 'flour', to: 'board' })
    expect([can(k, { k: 'cut' }), can(k, { k: 'put', food: 'milk', to: 'board' }), can(k, { k: 'put', food: 'flour', to: 'board' })]).toEqual([false, false, false])
    apply(k, { k: 'put', food: 'fish', to: 'board' })
    expect([can(k, { k: 'cut' }), can(k, { k: 'put', food: 'berry', to: 'board' })]).toEqual([true, false])
    apply(k, { k: 'pour', to: 'pot' })
    expect(k.pot.items).toMatchObject([{ food: 'flour', fill: 'fish', cut: 0 }])
    apply(k, { k: 'put', food: 'cabbage', to: 'board' })
    apply(k, { k: 'cut' })
    expect(can(k, { k: 'put', food: 'meat', to: 'board' })).toBe(false)
  })
})

describe('the guest', () => {
  it('wants it wrapped, and knows what is in it', () => {
    const make = (acts: Act[]) => shift(newKitchen(), [...acts, { k: 'water', to: 'pot' }, { k: 'sugar', to: 'pot' }, { k: 'fire', to: 'pot' }].map((a, i) => ({ ...a, at: i / 10 }) as Done), 25)
    const loose = judge(make([{ k: 'put', food: 'flour', to: 'pot' }, { k: 'put', food: 'berry', to: 'pot' }]), 'varenyky')
    expect(loose.stars).toBe(4)
    expect(loose.notes).toContainEqual({ k: 'loose' })
    const fishy = judge(make([{ k: 'put', food: 'flour', to: 'board' }, { k: 'put', food: 'fish', to: 'board' }, { k: 'cut' }, { k: 'cut' }, { k: 'cut' }, { k: 'pour', to: 'pot' }]), 'varenyky')
    expect(fishy.notes.slice(0, 2)).toEqual([{ k: 'odd', food: 'fish' }, { k: 'missing', food: 'berry' }])
  })

  it.each(DISH_IDS)('gives five stars for %s made by its recipe, and nobody has slipped', (id) => {
    const acts = recipe(id)
    const seconds = acts[acts.length - 1].at + 1
    const k = shift(newKitchen(), acts, seconds)
    expect(judge(k, id)).toMatchObject({ stars: 5, notes: [{ k: 'fine' }] })
    expect(slips(newKitchen(), id, [{ acts, seconds }])).toEqual([])
    // It is no other dish: none is served by mistake with full stars.
    for (const other of DISH_IDS) if (other !== id) expect(judge(k, other).stars).toBeLessThan(5)
  })
  it('gives nothing for an empty plate', () => expect(judge(newKitchen(), 'borsch')).toMatchObject({ stars: 0, notes: [{ k: 'empty' }] }))
  it('finds a cherry in the borsch, and who has put it there', () => {
    const acts = recipe('borsch')
    const more: Done[] = [{ k: 'put', food: 'berry', to: 'pot', at: 2 }]
    const all = [{ acts, seconds: 50 }, { acts: more, seconds: 5 }]
    const k = newKitchen()
    for (const s of all) shift(k, s.acts, s.seconds)
    expect(judge(k, 'borsch')).toMatchObject({ stars: 4 })
    expect(judge(k, 'borsch').notes[0]).toEqual({ k: 'odd', food: 'berry' })
    expect(slips(newKitchen(), 'borsch', all)).toEqual([{ shift: 1, at: 2, k: 'odd', food: 'berry', act: 0 }])
  })
  it('marks the moment when something burns, and salt of the third time', () => {
    const acts: Done[] = [{ k: 'put', food: 'meat', to: 'pan', at: 1 }, { k: 'fire', to: 'pan', at: 3 }, ...[4, 5, 6].map((at): Done => ({ k: 'salt', to: 'pan', at }))]
    expect(slips(newKitchen(), 'roast', [{ acts, seconds: 60 }]).map((s) => [s.k, s.at])).toEqual([['salt', 6], ['burnt', 37], ['flare', 40]])
  })
})

describe('the party', () => {
  it.each([3, 4, 5, 6, 7, 8])('of %i: nobody cooks a dish twice, and nobody waits', (cooks) => {
    const p = newParty(cooks, seededRng(cooks))
    expect(new Set(p.orders).size).toBe(cooks)
    for (let dish = 0; dish < cooks; dish++) {
      const who = Array.from({ length: p.shifts }, (_, n) => Array.from({ length: cooks }, (_, c) => c).filter((c) => dishAt(p, c, n) === dish))
      expect(who.every((w) => w.length === 1)).toBe(true)
      expect(new Set(who.flat()).size).toBe(p.shifts)
    }
  })
  it('of two: each begins a dish and ends one of the other, and an apprentice works between them', () => {
    for (const apprentice of [true, false]) {
      const p = newParty(2, seededRng(5), apprentice)
      expect(new Set(p.orders).size).toBe(4)
      for (let n = 0; n < p.shifts; n++) {
        for (const c of [0, 1]) {
          expect(p.done[dishAt(p, c, n)].length === 0).toBe(isFirst(p, n))
          p.done[dishAt(p, c, n)].push(computerShift(p, dishAt(p, c, n), c, secondsAt(p, n), seededRng(n)))
        }
        between(p, n, seededRng(n))
        expect(isLast(p, n)).toBe(n % 2 === 1)
      }
      const who = p.done.map((d) => d.map((s) => s.cook))
      expect(who).toEqual(apprentice ? [[0, APPRENTICE, 1], [1, APPRENTICE, 0], [0, APPRENTICE, 1], [1, APPRENTICE, 0]] : [[0, 1], [1, 0], [0, 1], [1, 0]])
    }
  })
  it('the idea comes through to the end about every other time', () => {
    let [ok, all] = [0, 0]
    for (let seed = 1; seed <= 60; seed++) {
      const rng = seededRng(seed)
      const p = newParty(4, rng)
      for (let n = 0; n < p.shifts; n++)
        for (let c = 0; c < 4; c++) {
          const dish = dishAt(p, c, n)
          const s = computerShift(p, dish, c, secondsAt(p, n), rng)
          const { acts } = s
          // In time and in order, and each act can be done.
          expect(acts.every((a, i) => a.at <= secondsAt(p, n) && (!i || a.at >= acts[i - 1].at))).toBe(true)
          p.done[dish].push(s)
        }
      p.orders.forEach((order, d) => {
        all++
        ok += +(p.done[d][3].guess === order)
        expect(resultOf(p, d).stars).toBeLessThanOrEqual(5)
      })
    }
    expect(ok / all).toBeGreaterThan(0.4)
    expect(ok / all).toBeLessThan(0.7)
  })
  it('offers six dishes, the right one among them, in the order of the book', () => {
    for (const id of DISH_IDS) {
      const six = choices(newKitchen(), id, seededRng(3))
      expect(six).toHaveLength(6)
      expect(six).toContain(id)
      expect(six).toEqual(DISH_IDS.filter((d) => six.includes(d)))
    }
  })
  it('keeps to the old menu and shelf while somebody knows no other', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const rng = seededRng(seed)
      const p = newParty(4, rng, true, false)
      for (let n = 0; n < p.shifts; n++) for (let c = 0; c < 4; c++) p.done[dishAt(p, c, n)].push(computerShift(p, dishAt(p, c, n), c, secondsAt(p, n), rng))
      expect([...p.orders, ...p.done.flat().flatMap((s) => s.guess ?? [])].every((id) => OLD_DISHES.includes(id))).toBe(true)
      expect(p.done.flat().flatMap((s) => s.acts).every((a) => a.k !== 'put' || OLD_FOODS.includes(a.food))).toBe(true)
    }
  })
  it('the computer can make every dish: with time and luck it gets good stars', () => {
    for (const id of DISH_IDS) {
      const best = Math.max(...Array.from({ length: 40 }, (_, seed) => {
        const p = { ...newParty(3, seededRng(seed)), orders: [id, id, id] }
        p.done[0].push(computerShift(p, 0, 0, 35, seededRng(seed + 99)))
        return judge(kitchenOf(p, 0), id).stars
      }))
      expect([id, best >= 4]).toEqual([id, true])
    }
  })
  it('gives each cook a medal of their own, and none for the work of the computer', () => {
    const cut: Done[] = [{ k: 'put', food: 'onion', to: 'board', at: 1 }, ...[2, 3, 4].map((at): Done => ({ k: 'cut', at }))]
    const wrap: Done[] = [{ k: 'put', food: 'flour', to: 'board', at: 1 }, { k: 'put', food: 'berry', to: 'board', at: 2 }, ...[3, 4, 5].map((at): Done => ({ k: 'cut', at }))]
    const of = (cook: number, acts: Done[], auto?: true) => [{ cook, acts, seconds: 9, note: [], ...(auto ? { auto } : {}) }]
    expect(medals(['borsch', 'varenyky', 'kysil', 'borsch'], [of(0, cut), of(1, wrap), of(2, []), of(3, cut, true)], 4)).toEqual(['knife', 'shaper', 'calm', 'calm'])
  })
  it('no food can be drawn in a note', () => expect(SIGNS.filter((s) => (FOODS as readonly string[]).includes(s))).toEqual([]))
})
