/** Where the dashed line of a sea link is drawn: from shore to shore. */
import type { MapDef } from '../../engine/types'
import { inRing, ringsOf } from './land'

type Point = [number, number]
export type Segment = [Point, Point]

/** How far a link that wraps around the map runs past the edge. */
const STUB = 40
const CANDIDATES = 60
const SPREAD = 30
const SAMPLES = 12

export function seaLinkSegments(map: MapDef, a: string, b: string): Segment[] {
  const [from, to] = [a, b].map((id) => map.territories.find((t) => t.id === id)!)
  const points = (path: string) => ringsOf(path).flat()

  // More than half the map apart: the short way is over the edge.
  if (Math.abs(from.label[0] - to.label[0]) > map.width / 2) {
    const [west, east] = from.label[0] < to.label[0] ? [from, to] : [to, from]
    const start = points(west.path).reduce((best, p) => (p[0] < best[0] ? p : best))
    const end = points(east.path).reduce((best, p) => (p[0] > best[0] ? p : best))
    const lean = (end[1] - start[1]) / 4
    return [
      [start, [-STUB, start[1] + lean]],
      [end, [map.width + STUB, end[1] - lean]],
    ]
  }

  const { shores, rings } = coastOf(map)
  const [here, there] = [shores.get(a)!, shores.get(b)!]
  const length = ([p, q]: Segment) => Math.hypot(q[0] - p[0], q[1] - p[1])

  const overLand = ([p, q]: Segment) => {
    let n = 0
    for (let i = 1; i < SAMPLES; i++) {
      const at: Point = [p[0] + ((q[0] - p[0]) * i) / SAMPLES, p[1] + ((q[1] - p[1]) * i) / SAMPLES]
      if (rings.some(({ ring, box }) => at[0] >= box[0] && at[0] <= box[2] && at[1] >= box[1] && at[1] <= box[3] && inRing(at, ring))) n++
    }
    return n
  }
  // Coasts have hundreds of points, so not every pair is looked at: the shortest crossing from each
  // point, and a spread of longer ones. Take the one that is shortest and most over water.
  const crossings = [...here.map((p): Segment => [p, nearest(p, there)]), ...there.map((q): Segment => [nearest(q, here), q])]
  crossings.sort((x, y) => length(x) - length(y))
  const spread = thin(here).flatMap((p) => thin(there).map((q): Segment => [p, q]))
  const tried = [...crossings.slice(0, CANDIDATES), ...spread]
  let best = tried[0]
  let least = Infinity
  for (const segment of tried) {
    if (length(segment) >= least) continue
    const cost = length(segment) * (1 + overLand(segment))
    if (cost < least) [best, least] = [segment, cost]
  }
  return [best]
}

/** At most SPREAD points, evenly along the coast. */
const thin = (points: Point[]) => {
  const step = Math.ceil(points.length / SPREAD)
  return points.filter((_, i) => i % step === 0)
}

function nearest([x, y]: Point, points: Point[]): Point {
  let best = points[0]
  let least = Infinity
  for (const p of points) {
    const d = (p[0] - x) ** 2 + (p[1] - y) ** 2
    if (d < least) [best, least] = [p, d]
  }
  return best
}

interface Coast {
  /** By territory: its vertices on the shore. */
  shores: Map<string, Point[]>
  rings: { ring: Point[]; box: [number, number, number, number] }[]
}

const coasts = new WeakMap<MapDef, Coast>()

/** Worked out once for a map: every link needs it. */
function coastOf(map: MapDef): Coast {
  let coast = coasts.get(map)
  if (coast) return coast
  const lands = map.territories.map((t) => ({ id: t.id, rings: ringsOf(t.path) }))
  // A vertex shared with another territory is on a land border, not on the shore.
  const owners = new Map<string, number>()
  for (const { rings } of lands) for (const p of new Set(rings.flat().map(String))) owners.set(p, (owners.get(p) ?? 0) + 1)
  coast = {
    shores: new Map(
      lands.map(({ id, rings }) => {
        const all = rings.flat()
        const alone = all.filter((p) => owners.get(String(p)) === 1)
        return [id, alone.length ? alone : all]
      }),
    ),
    rings: lands.flatMap(({ rings }) =>
      rings.map((ring) => {
        const xs = ring.map((p) => p[0])
        const ys = ring.map((p) => p[1])
        return { ring, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as [number, number, number, number] }
      }),
    ),
  }
  coasts.set(map, coast)
  return coast
}
