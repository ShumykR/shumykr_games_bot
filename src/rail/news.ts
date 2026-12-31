/** What is new in a ride since it was last told of. Whole rides are ten times as long. */
import type { Cell, Thing } from './field'
import type { Ride, RideEvent, Unit } from './ride'

type Plain = Omit<Ride, 't' | 'cells' | 'track' | 'units' | 'events'>
export interface RideNews {
  t: number
  set?: Partial<Plain>
  cells?: [string, Thing | null][]
  /** The track from this rail on. */
  track?: [from: number, cells: Cell[]]
  units?: [number, Unit][]
  events?: RideEvent[]
}

const APART = new Set(['t', 'cells', 'track', 'units', 'events'])

export class Teller {
  private plain = new Map<string, string>()
  private cells = new Map<string, Thing>()
  private track: Cell[] = []
  private units: string[] = []

  /** Everybody has got the whole ride. */
  told(r: Ride): void {
    this.news(r)
  }

  news(r: Ride): RideNews {
    const news: RideNews = { t: r.t }
    for (const [k, value] of Object.entries(r)) {
      if (APART.has(k)) continue
      const json = JSON.stringify(value)
      if (this.plain.get(k) === json) continue
      this.plain.set(k, json)
      news.set = { ...news.set, [k]: value }
    }
    const cells: [string, Thing | null][] = []
    for (const k in r.cells) if (this.cells.get(k) !== r.cells[k]) cells.push([k, r.cells[k]])
    for (const k of this.cells.keys()) if (!(k in r.cells)) cells.push([k, null])
    for (const [k, what] of cells) what === null ? this.cells.delete(k) : this.cells.set(k, what)
    if (cells.length) news.cells = cells
    let same = 0
    while (same < r.track.length && this.track[same]?.[0] === r.track[same][0] && this.track[same][1] === r.track[same][1]) same++
    if (same < r.track.length || same < this.track.length) {
      news.track = [same, r.track.slice(same)]
      this.track = [...r.track]
    }
    r.units.forEach((u, i) => {
      const json = JSON.stringify(u)
      if (this.units[i] === json) return
      this.units[i] = json
      ;(news.units ??= []).push([i, u])
    })
    if (r.events.length) news.events = r.events
    return news
  }
}

/** The ride brought up to the news. The events are left to whoever shows them. */
export function withNews(r: Ride, news: RideNews): void {
  r.t = news.t
  Object.assign(r, news.set)
  for (const [k, what] of news.cells ?? []) {
    if (what === null) delete r.cells[k]
    else r.cells[k] = what
  }
  if (news.track) r.track.splice(news.track[0], Infinity, ...news.track[1])
  for (const [i, u] of news.units ?? []) r.units[i] = u
}
