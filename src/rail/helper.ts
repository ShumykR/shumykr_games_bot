/** A player led by the computer. It gathers and helps, but never lays a rail: the way is for people to choose. */
import { cellOf, key, SIDES, type Cell } from './field'
import { capOf, CAR, endOf, route, wagon, type Job, type Ride, type Stock } from './ride'

/** How far ahead of the last rail it goes. */
const AHEAD = 7
/** So much of everything is enough for now. */
const PLENTY = 8

/** The nearest thing of a kind that nobody else has marked. */
export function nearest(r: Ride, seat: number, load: Stock): Job | null {
  const marked = new Set(r.units.flatMap((u, i) => (i === seat ? [] : u.jobs.map((j) => key(j.x, j.y)))))
  const [from, to] = [r.track[Math.floor(r.s)][1] - 6, endOf(r)[1] + AHEAD]
  const grown = load === 'wood' ? 'tree' : 'rock'
  const u = r.units[seat]
  let found: Job | null = null
  route(r, [u.x, u.y], (x, y) => {
    if (y < from || y > to) return false
    if (r.cells[key(x, y)] === load && !marked.has(key(x, y))) return !!(found = { k: 'pick', x, y })
    for (const [a, b] of SIDES) {
      const k = key(x + a, y + b)
      if (r.cells[k] === grown && !marked.has(k) && y + b >= from) return !!(found = { k: 'cut', x: x + a, y: y + b })
    }
    return false
  })
  return found
}

/** The nearest rail behind the train: where no trees are left, it gives a log. */
export function oldRail(r: Ride): Job | null {
  for (let i = Math.floor(r.s - 2 * CAR - 1.1); i >= Math.max(0, r.s - 14); i--) if (!r.taken.includes(i)) return { k: 'take', x: r.track[i][0], y: r.track[i][1] }
  return null
}

export function help(r: Ride, seat: number): Job | null {
  const u = r.units[seat]
  const [wx, wy] = wagon(r)
  if (r.down !== null) return { k: 'raise', x: wx, y: wy }
  // Never the first at the cat, but it joins.
  if (r.cat && r.cat.calm > 0 && r.t >= r.cat.comes) return { k: 'pet', x: r.cat.x, y: r.cat.y }
  // In the hands of a player whom the computer replaces.
  if (u.n >= capOf(r) || u.hand === 'parcel') return { k: 'wagon', x: wx, y: wy }
  const coming = (load: Stock) => r.stock[load] + r.units.reduce((sum, v) => sum + (v !== u && v.hand === load ? v.n : 0), 0)
  if (!u.n && Math.min(coming('wood'), coming('iron')) >= PLENTY) return null
  const wants: Stock[] = u.hand ? [u.hand] : coming('wood') <= coming('iron') ? ['wood', 'iron'] : ['iron', 'wood']
  for (const load of wants) {
    const job = nearest(r, seat, load)
    if (job) return job
  }
  if (wants[0] === 'wood' && r.stock.wood < 2) return oldRail(r)
  return u.n ? { k: 'wagon', x: wx, y: wy } : null
}

/** The cheapest way for the rails to the station; things to be cut, bridged or petted cost more. */
export function wayAhead(r: Ride): Cell[] {
  const end = endOf(r)
  const gate = r.pre[0]
  const laid = new Set(r.track.map((c) => key(...c)))
  const cost = new Map<string, number>([[key(...end), 0]])
  const back = new Map<string, string>()
  const open: Cell[] = [end]
  while (open.length) {
    open.sort((a, b) => cost.get(key(...b))! - cost.get(key(...a))!)
    const c = open.pop()!
    if (Math.abs(c[0] - gate[0]) + Math.abs(c[1] - gate[1]) === 1) {
      const way: Cell[] = []
      for (let k = key(...c); k !== key(...end); k = back.get(k)!) way.unshift(cellOf(k))
      return way
    }
    for (const [a, b] of SIDES) {
      const [x, y] = [c[0] + a, c[1] + b]
      const k = key(x, y)
      const what = r.cells[k]
      if (x < 0 || x > 8 || y < 0 || y > gate[1] || what === 'house' || laid.has(k) || r.pre.some((p) => p[0] === x && p[1] === y)) continue
      const lies = r.cat && y === r.cat.y && x >= r.cat.x && x < r.cat.x + 4
      const price = cost.get(key(...c))! + 1 + (what === 'tree' || what === 'rock' ? 2 : what === 'water' ? 3 : 0) + (lies ? 6 : 0)
      if (price >= (cost.get(k) ?? Infinity)) continue
      cost.set(k, price)
      back.set(k, key(...c))
      open.push([x, y])
    }
  }
  return []
}
