import type { Position } from 'geojson'

/** Sutherland–Hodgman: the part of a closed ring inside the box, or an empty list. */
export function clipRing(ring: Position[], [x0, y0, x1, y1]: [number, number, number, number]): Position[] {
  const edges: [axis: 0 | 1, limit: number, sign: 1 | -1][] = [
    [0, x0, 1],
    [0, x1, -1],
    [1, y0, 1],
    [1, y1, -1],
  ]
  let points = ring.slice(0, -1)
  for (const [axis, limit, sign] of edges) {
    const inside = (p: Position) => (p[axis] - limit) * sign >= 0
    points = points.flatMap((b, i) => {
      const a = points[(i + points.length - 1) % points.length]
      const out: Position[] = []
      if (inside(a) !== inside(b)) {
        const t = (limit - a[axis]) / (b[axis] - a[axis])
        out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])])
      }
      if (inside(b)) out.push(b)
      return out
    })
  }
  return points.length < 3 ? [] : [...points, points[0]]
}
