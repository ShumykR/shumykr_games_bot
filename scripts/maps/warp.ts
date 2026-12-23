// Gentle, continuous distortions that give crowded regions more room.
import type { Position } from 'geojson'
import type { LonLat, Project } from './config.ts'

/**
 * Magnifies the disc around `center` that reaches `edge`: (1 + strength) times in the middle,
 * squeezed towards the rim, untouched outside. `strength` must be below 3.
 */
export function magnify(project: Project, center: LonLat, edge: LonLat, strength: number): Project {
  return (at, key) => {
    const [x, y] = project(at, key)
    const [cx, cy] = project(center, key)
    const [ex, ey] = project(edge, key)
    const u = Math.hypot(x - cx, y - cy) / Math.hypot(ex - cx, ey - cy)
    if (u >= 1) return [x, y]
    const factor = 1 + strength * (1 - u) ** 2
    return [cx + (x - cx) * factor, cy + (y - cy) * factor] satisfies Position
  }
}
