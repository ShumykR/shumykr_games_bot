/** Where the dashed line of a sea link is drawn: from shore to shore. */
import type { MapDef } from '../../engine/types'
import { inRing, ringsOf } from './land'

type Point = [number, number]
export type Segment = [Point, Point]

/** How far a link that wraps around the map runs past the edge. */
const STUB = 40
const CANDIDATES = 60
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

  // A vertex shared with another territory is on a land border, not on the shore.
  const owners = new Map<string, number>()
  for (const t of map.territories) for (const p of new Set(points(t.path).map(String))) owners.set(p, (owners.get(p) ?? 0) + 1)
  const shore = (path: string) => {
    const all = points(path)
    const alone = all.filter((p) => owners.get(String(p)) === 1)
    return alone.length ? alone : all
  }

  const pairs: Segment[] = shore(from.path).flatMap((p) => shore(to.path).map((q): Segment => [p, q]))
  const length = ([p, q]: Segment) => Math.hypot(q[0] - p[0], q[1] - p[1])
  pairs.sort((x, y) => length(x) - length(y))

  const rings = map.territories.flatMap((t) => ringsOf(t.path))
  const overLand = ([p, q]: Segment) => {
    let n = 0
    for (let i = 1; i < SAMPLES; i++) {
      const at: Point = [p[0] + ((q[0] - p[0]) * i) / SAMPLES, p[1] + ((q[1] - p[1]) * i) / SAMPLES]
      if (rings.some((ring) => inRing(at, ring))) n++
    }
    return n
  }
  // Among the shortest crossings, and a spread of longer ones, take the one that is most over water.
  const step = Math.max(1, Math.floor(pairs.length / CANDIDATES))
  const tried = [...pairs.slice(0, CANDIDATES), ...pairs.filter((_, i) => i % step === 0)]
  const cost = new Map(tried.map((s) => [s, length(s) * (1 + overLand(s))]))
  return [tried.reduce((best, s) => (cost.get(s)! < cost.get(best)! ? s : best))]
}
