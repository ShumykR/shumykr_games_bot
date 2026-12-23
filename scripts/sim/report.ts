import type { MapDef } from '../../src/engine'
import type { GameRecord } from './game'

export interface Tally {
  games: number
  wins: number
}

export interface Summary {
  games: number
  firstWins: number
  secondWins: number
  draws: number
  averageGap: number
  averageTurns: number
  eliminations: number
  /** Eliminations by who was thrown out. */
  eliminatedFirst: number
  /** Games where someone led after round 5, and those the leader won. */
  leader: Tally
  leaderFirst: Tally
  leaderSecond: Tally
  /** By starting capital: how often its holder won, overall and by turn order. */
  capitals: Record<string, Tally>
  capitalsFirst: Record<string, Tally>
  capitalsSecond: Record<string, Tally>
  /** By region bonus held after round 5: how often the holder won. */
  regions: Record<string, Tally>
  regionsFirst: Record<string, Tally>
  regionsSecond: Record<string, Tally>
}

function count(tally: Tally, won: boolean) {
  tally.games++
  if (won) tally.wins++
}

const at = (table: Record<string, Tally>, key: string): Tally => (table[key] ??= { games: 0, wins: 0 })

export function summarize(records: GameRecord[]): Summary {
  const s: Summary = {
    games: records.length,
    firstWins: 0,
    secondWins: 0,
    draws: 0,
    averageGap: 0,
    averageTurns: 0,
    eliminations: 0,
    eliminatedFirst: 0,
    leader: { games: 0, wins: 0 },
    leaderFirst: { games: 0, wins: 0 },
    leaderSecond: { games: 0, wins: 0 },
    capitals: {},
    capitalsFirst: {},
    capitalsSecond: {},
    regions: {},
    regionsFirst: {},
    regionsSecond: {},
  }
  for (const r of records) {
    if (r.winner === 'draw') s.draws++
    else if (r.winner === r.first) s.firstWins++
    else s.secondWins++
    s.averageGap += r.gap / records.length
    s.averageTurns += r.turns / records.length
    if (r.reason === 'elimination') {
      s.eliminations++
      if (r.winner !== r.first) s.eliminatedFirst++
    }
    r.capitals.forEach((capital, seat) => {
      const won = r.winner !== 'draw' && (r.winner === r.first) === (seat === 0)
      count(at(s.capitals, capital), won)
      count(at(seat === 0 ? s.capitalsFirst : s.capitalsSecond, capital), won)
    })
    if (!r.mid) continue
    const { leader, regions } = r.mid
    if (leader !== null) {
      count(s.leader, r.winner === leader)
      count(leader === r.first ? s.leaderFirst : s.leaderSecond, r.winner === leader)
    }
    for (const [region, holder] of Object.entries(regions)) {
      count(at(s.regions, region), r.winner === holder)
      count(at(holder === r.first ? s.regionsFirst : s.regionsSecond, region), r.winner === holder)
    }
  }
  return s
}

/** "54.2% ±2.2" with the 95% confidence half-width. */
function percent(wins: number, games: number): string {
  if (!games) return '—'
  const p = wins / games
  return `${(100 * p).toFixed(1)}% ±${(196 * Math.sqrt((p * (1 - p)) / games)).toFixed(1)}`
}

const rate = (t: Tally | undefined) => (t ? `${percent(t.wins, t.games)} (n=${t.games})` : '—')

export function formatReport(map: MapDef, s: Summary): string {
  const lines = [
    `== ${map.name.en} (${map.id}): ${s.games} games`,
    `Wins: first ${percent(s.firstWins, s.games)}, second ${percent(s.secondWins, s.games)}, draws ${percent(s.draws, s.games)}   [target: first 45–55%]`,
    `Leader after round 5 wins: ${rate(s.leader)}   [target: at most 80%]`,
    `  leader moving first ${rate(s.leaderFirst)}, moving second ${rate(s.leaderSecond)}`,
    `Average final territory gap: ${s.averageGap.toFixed(2)}`,
    `Eliminations: ${percent(s.eliminations, s.games)} (first player thrown out ${s.eliminatedFirst}, second ${s.eliminations - s.eliminatedFirst})`,
    `Average turns: ${s.averageTurns.toFixed(1)} (of 20)`,
    '',
    'Win rate by starting capital (cap): any seat | as first | as second',
  ]
  const share = (t: Tally) => t.wins / t.games
  for (const t of [...map.territories].filter((t) => s.capitals[t.id]).sort((a, b) => share(s.capitals[b.id]) - share(s.capitals[a.id]))) {
    lines.push(`  ${`${t.id} (${t.cap})`.padEnd(22)} ${rate(s.capitals[t.id])} | ${rate(s.capitalsFirst[t.id])} | ${rate(s.capitalsSecond[t.id])}`)
  }
  lines.push('', 'Holder of a region bonus after round 5 wins (bonus, territories, sum of caps): any | first | second')
  for (const region of map.regions) {
    const members = map.territories.filter((t) => t.region === region.id)
    const caps = members.reduce((sum, t) => sum + t.cap, 0)
    lines.push(
      `  ${`${region.id} (+${region.bonus}, ${members.length}, ${caps})`.padEnd(22)} ${rate(s.regions[region.id])} | ${rate(s.regionsFirst[region.id])} | ${rate(s.regionsSecond[region.id])}`,
    )
  }
  return lines.join('\n')
}
