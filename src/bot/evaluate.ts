import { catchUpIncome, CONFIG, type GameView } from '../engine'
import { chance, defense, NEUTRAL, type Board, type Graph } from './position'

/** How the bot weighs a position. Tuned by playing variants against each other. */
export const WEIGHTS = {
  /** An attack must be worth more than this. */
  minAttackGain: 0.8,
  /** How much the next attack of a chain counts. */
  followUp: 0.5,
  territory: 1,
  /** Added to the territory weight, growing towards the last round: territories decide the game. */
  territoryLate: 2,
  income: 1.2,
  region: 1.6,
  units: 0.6,
  /** Expected loss to the opponent's next attacks. */
  threat: 0.6,
  /** The same while still attacking: reinforcements are yet to cover the border. */
  threatEarly: 0.35,
  chance: 0.3,
  /** Holding the opponent's capital. */
  capital: 1.5,
}

export type Weights = typeof WEIGHTS

export interface Context {
  g: Graph
  me: number
  capitals: [number, number]
  w: Weights
  territory: number
  horizon: number
  threat: number
  round: number
}

export function contextOf(g: Graph, view: GameView, w: Weights): Context {
  const progress = view.round / CONFIG.maxRounds
  // Turns the opponent still has after this one: none if we close the last round.
  const opponentMoves = !(view.round >= CONFIG.maxRounds && view.current !== view.first)
  const roundsLeft = CONFIG.maxRounds - view.round
  return {
    g,
    me: view.you,
    capitals: [g.index.get(view.capitals[0])!, g.index.get(view.capitals[1])!],
    w,
    territory: w.territory + w.territoryLate * progress * progress,
    horizon: Math.min(roundsLeft, 3) / 3,
    threat: !opponentMoves ? 0 : view.phase === 'attack' ? w.threatEarly : w.threat,
    round: view.round,
  }
}

/** Value of a position for the bot: higher is better. */
export function evaluate(c: Context, b: Board): number {
  const { g, me, w, capitals } = c
  const { owner, units: unitsAt } = b
  const { region, neighbors } = g
  const count = [0, 0]
  const units = [0, 0]
  const held = [new Array<number>(g.regionSize.length).fill(0), new Array<number>(g.regionSize.length).fill(0)]
  for (let t = 0; t < owner.length; t++) {
    const p = owner[t]
    if (p === NEUTRAL) continue
    count[p]++
    units[p] += unitsAt[t]
    if (region[t] >= 0) held[p][region[t]]++
  }
  if (count[1 - me] === 0) return 1000
  if (count[me] === 0) return -1000

  let score = 0
  for (let p = 0; p < 2; p++) {
    let income = Math.ceil(count[p] / CONFIG.territoriesPerReinforcement) + catchUpIncome(count[p], count[1 - p], c.round)
    let progress = 0
    for (let r = 0; r < g.regionSize.length; r++) {
      const share = held[p][r] / g.regionSize[r]
      if (share === 1) income += g.regionBonus[r]
      progress += g.regionBonus[r] * share * share * share
    }
    if (b.owner[capitals[p]] !== p) income -= CONFIG.capitalLossPenalty
    let value = c.territory * count[p] + w.units * units[p] + c.horizon * (w.income * Math.max(CONFIG.minIncome, income) + w.region * progress)
    if (b.owner[capitals[1 - p]] === p) value += c.horizon * w.capital
    score += p === me ? value : -value
  }

  // What can be taken: by the opponent next, and by us on the turn after.
  for (let t = 0; t < owner.length; t++) {
    const p = owner[t]
    const attacker = p === NEUTRAL ? me : 1 - p
    const weight = attacker === me ? w.chance : c.threat
    if (weight === 0) continue
    let strongest = 0
    const around = neighbors[t]
    for (let i = 0; i < around.length; i++) {
      const n = around[i]
      if (owner[n] === attacker && unitsAt[n] > strongest) strongest = unitsAt[n]
    }
    if (strongest < CONFIG.minAttackUnits) continue

    let stake = c.territory
    if (p !== NEUTRAL) {
      const r = g.region[t]
      if (r >= 0 && held[p][r] === g.regionSize[r]) stake += c.horizon * w.income * g.regionBonus[r]
      if (capitals[p] === t) stake += c.horizon * w.income * CONFIG.capitalLossPenalty
    }
    const loss = weight * chance(strongest, defense(b, capitals, t)) * stake
    score += p === me ? -loss : attacker === me ? loss : 0
  }
  return score
}
