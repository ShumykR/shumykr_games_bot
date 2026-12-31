/** An evening without a server: you and two cooks of the computer, each with a dish to begin and two to go on with. */
import type { Rng } from '../../engine/types'
import { choices, cook, noteFor, seen, suppose, type Sign } from '../../kitchen/cook'
import type { DishId } from '../../kitchen/food'
import { dishAt, kitchenOf, newParty, resultOf, secondsOf, type Party, type Result } from '../../kitchen/party'
import type { Done, Kitchen } from '../../kitchen/stove'

export const COOKS = 3
export const ME = 0

export class LocalKitchen {
  readonly party: Party
  n = 0
  constructor(private readonly rng: Rng) {
    this.party = newParty(COOKS, rng)
  }
  get dish(): number {
    return dishAt(this.party, ME, this.n)
  }
  get order(): DishId | null {
    return this.n ? null : this.party.orders[this.dish]
  }
  /** From the one who was here before. */
  get note(): Sign[] {
    return this.n ? this.party.done[this.dish][this.n - 1].note : []
  }
  get before(): number {
    return this.n ? this.party.done[this.dish][this.n - 1].cook : ME
  }
  get seconds(): number {
    return secondsOf(this.n)
  }
  get last(): boolean {
    return this.n === this.party.shifts - 1
  }
  kitchen(): Kitchen {
    return kitchenOf(this.party, this.dish)
  }
  options(after: Kitchen): DishId[] {
    return choices(seen(after), this.party.orders[this.dish], this.rng)
  }
  /** Your shift is over, and so are those of the others. */
  end(acts: Done[], seconds: number, note: Sign[], guess?: DishId): void {
    const { party: p, n, rng } = this
    for (let c = 0; c < p.cooks; c++) {
      const dish = dishAt(p, c, n)
      if (c === ME) {
        p.done[dish].push({ cook: c, acts, seconds, note, ...(guess ? { guess } : {}) })
        continue
      }
      const k = kitchenOf(p, dish)
      const id = n ? suppose(seen(k), p.done[dish][n - 1].note, rng) : p.orders[dish]
      p.done[dish].push({ cook: c, acts: cook(k, id, secondsOf(n), rng), seconds: secondsOf(n), note: [], ...(n ? { guess: id } : {}) })
      p.done[dish][n].note = noteFor(id, seen(kitchenOf(p, dish)), rng)
    }
    this.n++
  }
  /** Your own dish comes last: it has been waited for the longest. */
  results(): Result[] {
    return [1, 2, 0].map((dish) => resultOf(this.party, dish))
  }
}
