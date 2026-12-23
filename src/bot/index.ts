import { attackTargets, CONFIG, type Action, type CardType, type GameView, type MapDef, type Rng } from '../engine'
import { contextOf, evaluate, WEIGHTS, type Context, type Weights } from './evaluate'
import { boardOf, chance, copy, defense, graphOf, NEUTRAL, type Board, type Graph } from './position'

/** What a card in hand is worth: it is played only for a larger gain. */
const CARD_VALUE = 0.8
/** A capture earns the card at the end of the turn; capturing a capital, one at once. */
const DRAW_VALUE = 0.6

interface Bot {
  view: GameView
  g: Graph
  c: Context
  board: Board
  rng: Rng
}

interface Choice {
  gain: number
  action: Action
}

const better = (a: Choice | null, b: Choice | null): Choice | null => (!a || (b && b.gain > a.gain) ? b : a)

interface Attack {
  from: number
  to: number
  airborne: boolean
}

function attacks({ view, g, board }: Bot, map: MapDef, airborne: boolean): Attack[] {
  const list: Attack[] = []
  for (let from = 0; from < g.ids.length; from++) {
    if (board.owner[from] !== view.you || board.units[from] < CONFIG.minAttackUnits) continue
    const targets = airborne
      ? attackTargets(map, view, g.ids[from], true).map((id) => g.index.get(id)!)
      : g.neighbors[from].filter((n) => board.owner[n] !== view.you)
    for (const to of targets) list.push({ from, to, airborne })
  }
  return list
}

/**
 * Expected change of the position's value from one attack. With `ahead`, a capture also counts
 * the best attack that can carry on from the new territory, since attacks are few and order matters.
 */
function attackGain(bot: Bot, { from, to }: Attack, now: number, assault: boolean, retreat: boolean, ahead: boolean): number {
  const { view, g, c, board } = bot
  const p = chance(board.units[from] + (assault ? CONFIG.assaultBonus : 0), defense(board, c.capitals, to))

  const won = copy(board)
  const moved = Math.min(won.units[from] - 1, g.caps[to])
  const loser = won.owner[to]
  won.owner[to] = view.you
  won.units[to] = moved
  won.units[from] -= moved
  if (loser !== NEUTRAL && won.fortified[loser] === to) won.fortified[loser] = -1
  const value = evaluate(c, won)
  let success = value
  const enemyCapital = loser !== NEUTRAL && to === c.capitals[loser]
  const left = view.attacksLeft - 1 + (enemyCapital ? CONFIG.capitalCaptureAttacks : 0)
  if (ahead && left > 0 && won.units[to] >= CONFIG.minAttackUnits) {
    let next = 0
    const onwards = { ...bot, board: won, view: { ...view, attacksLeft: left, captured: true } }
    for (const n of g.neighbors[to]) {
      if (won.owner[n] === view.you) continue
      next = Math.max(next, attackGain(onwards, { from: to, to: n, airborne: false }, value, false, false, false))
    }
    success += c.w.followUp * next
  }
  if (view.hand.length < CONFIG.handLimit) {
    const enemy = 1 - view.you
    const firstCapital = to === c.capitals[enemy] && !view.capitalClaimed[enemy]
    success += (view.captured ? 0 : DRAW_VALUE) + (firstCapital ? DRAW_VALUE : 0)
  }

  const lost = copy(board)
  lost.units[from] = retreat ? Math.ceil(lost.units[from] / 2) : 1

  return p * success + (1 - p) * evaluate(c, lost) - now
}

function bestAttack(bot: Bot, list: Attack[], assault: boolean, retreat: boolean) {
  const now = evaluate(bot.c, bot.board)
  let best: (Attack & { gain: number }) | null = null
  for (const a of list) {
    const gain = attackGain(bot, a, now, assault, retreat, true) + bot.rng() * 1e-6
    if (!best || gain > best.gain) best = { ...a, gain }
  }
  return best
}

const canPlay = (view: GameView, card: CardType) => !view.cardPlayed && view.hand.includes(card)

/** With a full hand (the next card would be lost) or no turns left, holding a card is worth nothing. */
const cardValue = (view: GameView) =>
  view.hand.length >= CONFIG.handLimit || view.round >= CONFIG.maxRounds ? 0 : CARD_VALUE

function sabotage(bot: Bot): Choice | null {
  const { view, g, c, board } = bot
  if (!canPlay(view, 'sabotage')) return null
  const now = evaluate(c, board)
  let best: Choice | null = null
  for (let t = 0; t < g.ids.length; t++) {
    if (board.owner[t] !== 1 - view.you || board.units[t] <= 1) continue
    const next = copy(board)
    next.units[t] = Math.max(1, next.units[t] - CONFIG.sabotageDamage)
    best = better(best, { gain: evaluate(c, next) - now, action: { t: 'card', card: 'sabotage', target: g.ids[t] } })
  }
  return best
}

function attackPhase(bot: Bot, map: MapDef): Action {
  const { view, g, c } = bot
  const direct = attacks(bot, map, false)
  const plain = bestAttack(bot, direct, view.assault, view.retreat)
  const plainGain = plain && plain.gain > c.w.minAttackGain ? plain.gain : 0

  let card: Choice | null = sabotage(bot)
  if (canPlay(view, 'airborne')) {
    const drop = bestAttack(bot, attacks(bot, map, true), view.assault, view.retreat)
    if (drop) {
      card = better(card, {
        gain: drop.gain - plainGain,
        action: { t: 'card', card: 'airborne', from: g.ids[drop.from], target: g.ids[drop.to] },
      })
    }
  }
  if (canPlay(view, 'assault')) {
    const boosted = bestAttack(bot, direct, true, view.retreat)
    if (boosted) card = better(card, { gain: boosted.gain - plainGain, action: { t: 'card', card: 'assault' } })
  }
  if (canPlay(view, 'retreat')) {
    const safe = bestAttack(bot, direct, view.assault, true)
    if (safe) card = better(card, { gain: safe.gain - plainGain, action: { t: 'card', card: 'retreat' } })
  }
  if (card && card.gain > cardValue(view)) return card.action

  if (plain && plain.gain > c.w.minAttackGain) return { t: 'attack', from: g.ids[plain.from], to: g.ids[plain.to] }
  return { t: 'endAttack' }
}

function maneuverPhase(bot: Bot): Action {
  const { view, g, c, board } = bot
  const card = sabotage(bot)
  if (card && card.gain > cardValue(view)) return card.action

  const now = evaluate(c, board)
  let best: Choice = { gain: 0.01, action: { t: 'skipManeuver' } }
  for (let from = 0; from < g.ids.length; from++) {
    if (board.owner[from] !== view.you) continue
    for (const to of g.neighbors[from]) {
      if (board.owner[to] !== view.you) continue
      const most = Math.min(board.units[from] - 1, g.caps[to] - board.units[to])
      for (let count = 1; count <= most; count++) {
        const next = copy(board)
        next.units[from] -= count
        next.units[to] += count
        const gain = evaluate(c, next) - now + bot.rng() * 1e-6
        if (gain > best.gain) best = { gain, action: { t: 'maneuver', from: g.ids[from], to: g.ids[to], count } }
      }
    }
  }
  return best.action
}

/** Places units one by one where each helps most. */
function placements(bot: Bot, amount: number): { placed: Record<string, number>; board: Board } {
  const { view, g, c } = bot
  const board = copy(bot.board)
  const placed: Record<string, number> = {}
  for (let left = amount; left > 0; left--) {
    let best = -1
    let bestScore = -Infinity
    for (let t = 0; t < g.ids.length; t++) {
      if (board.owner[t] !== view.you || board.units[t] >= g.caps[t]) continue
      board.units[t]++
      const score = evaluate(c, board) + bot.rng() * 1e-6
      board.units[t]--
      if (score > bestScore) {
        best = t
        bestScore = score
      }
    }
    if (best < 0) break
    board.units[best]++
    placed[g.ids[best]] = (placed[g.ids[best]] ?? 0) + 1
  }
  return { placed, board }
}

function reinforcePhase(bot: Bot): Action {
  const { view, g, c } = bot
  const { placed, board } = placements(bot, view.reinforcements)
  let card: Choice | null = null
  if (canPlay(view, 'mobilize')) {
    const more = placements(bot, view.reinforcements + CONFIG.mobilizeBonus).board
    card = { gain: evaluate(c, more) - evaluate(c, board), action: { t: 'card', card: 'mobilize' } }
  }
  if (canPlay(view, 'fortify')) {
    const now = evaluate(c, board)
    for (let t = 0; t < g.ids.length; t++) {
      if (board.owner[t] !== view.you) continue
      const next = copy(board)
      next.fortified[view.you] = t
      card = better(card, { gain: evaluate(c, next) - now, action: { t: 'card', card: 'fortify', target: g.ids[t] } })
    }
  }
  if (card && card.gain > cardValue(view)) return card.action
  return { t: 'reinforce', placements: placed }
}

const CARD_PREFERENCE: CardType[] = ['airborne', 'mobilize', 'assault', 'fortify', 'sabotage', 'retreat']

function drawPhase(view: GameView): Action {
  const rank = (card: CardType) => CARD_PREFERENCE.indexOf(card) + (view.hand.includes(card) ? CARD_PREFERENCE.length : 0)
  const offered = view.drawChoice!
  const index = offered.reduce((best, card, i) => (rank(card) < rank(offered[best]) ? i : best), 0)
  return { t: 'pickCard', index }
}

/** A legal action for the viewer, whose turn it must be. Sees only what the view shows. */
export function chooseAction(map: MapDef, view: GameView, rng: Rng, weights: Weights = WEIGHTS): Action {
  if (view.phase === 'draw') return drawPhase(view)
  const g = graphOf(map)
  const bot: Bot = { view, g, c: contextOf(g, view, weights), board: boardOf(g, view), rng }
  if (view.phase === 'attack') return attackPhase(bot, map)
  if (view.phase === 'maneuver') return maneuverPhase(bot)
  return reinforcePhase(bot)
}
