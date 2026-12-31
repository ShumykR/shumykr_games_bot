/** An evening without a server: you and two cooks of the computer, each with a dish to begin and two to go on with. */
import type { Rng } from '../../engine/types'
import { choices, seen, type Sign } from '../../kitchen/cook'
import type { DishId } from '../../kitchen/food'
import { computerShift, dishAt, isLast, kitchenOf, newParty, resultOf, secondsAt, type Party, type Result } from '../../kitchen/party'
import type { Done, Kitchen } from '../../kitchen/stove'

export const COOKS = 3
export const ME = 0

export class LocalKitchen {
  readonly party: Party
  n = 0
  /** `length`: of your shifts, for a test on a slow machine. */
  constructor(private readonly rng: Rng, private readonly length?: number) {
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
    return this.length ?? secondsAt(this.party, this.n)
  }
  get last(): boolean {
    return isLast(this.party, this.n)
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
      p.done[dish].push(c === ME ? { cook: c, acts, seconds, note, ...(guess ? { guess } : {}) } : computerShift(p, dish, c, secondsAt(p, n), rng))
    }
    this.n++
  }
  /** Your own dish comes last: it has been waited for the longest. */
  results(): Result[] {
    return [1, 2, 0].map((dish) => resultOf(this.party, dish))
  }
}
