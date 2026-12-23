import { CONFIG } from './config'

/** distribution(n)[sum] = probability that n dice add up to sum. */
function distribution(dice: number): number[] {
  let dist = [1]
  for (let i = 0; i < dice; i++) {
    const next = new Array<number>(dist.length + CONFIG.dieSides).fill(0)
    dist.forEach((p, sum) => {
      for (let face = 1; face <= CONFIG.dieSides; face++) next[sum + face] += p / CONFIG.dieSides
    })
    dist = next
  }
  return dist
}

/** Exact probability that the attacker's total is strictly higher than the defender's. */
export function winChance(attackDice: number, defenseDice: number): number {
  const attack = distribution(attackDice)
  const defense = distribution(defenseDice)
  let win = 0
  let defenseBelow = 0
  for (let sum = 0; sum < attack.length; sum++) {
    win += attack[sum] * defenseBelow
    defenseBelow += defense[sum] ?? 0
  }
  return win
}
