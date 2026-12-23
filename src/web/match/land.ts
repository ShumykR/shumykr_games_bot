import type { MapDef } from '../../engine/types'

/** The rings of a path made of absolute M, L and Z, which is all the map build writes. */
export function ringsOf(path: string): [number, number][][] {
  return path
    .split(/[MZ]/)
    .filter((part) => part.trim())
    .map((part) => part.split('L').map((pair) => pair.trim().split(/[ ,]+/).map(Number) as [number, number]))
}

export function inRing([x, y]: [number, number], ring: [number, number][]): boolean {
  let inside = false
  ring.forEach(([x1, y1], i) => {
    const [x2, y2] = ring[(i + 1) % ring.length]
    if (y1 > y !== y2 > y && x < x1 + ((y - y1) / (y2 - y1)) * (x2 - x1)) inside = !inside
  })
  return inside
}

/** Points of an even grid that lie on land. */
export function landPoints(map: MapDef, step = Math.max(map.width, map.height) / 50): [number, number][] {
  const rings = map.territories.flatMap((t) => ringsOf(t.path))
  const points: [number, number][] = []
  for (let y = step / 2; y < map.height; y += step) {
    const crossings: number[] = []
    // Ring by ring and even-odd, so a shared border never leaves a hole.
    const inside: [number, number][] = []
    for (const ring of rings) {
      crossings.length = 0
      ring.forEach(([x1, y1], i) => {
        const [x2, y2] = ring[(i + 1) % ring.length]
        if (y1 > y !== y2 > y) crossings.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1))
      })
      crossings.sort((a, b) => a - b)
      for (let i = 0; i + 1 < crossings.length; i += 2) inside.push([crossings[i], crossings[i + 1]])
    }
    for (let x = step / 2; x < map.width; x += step) {
      if (inside.some(([from, to]) => x >= from && x <= to)) points.push([x, y])
    }
  }
  return points
}
