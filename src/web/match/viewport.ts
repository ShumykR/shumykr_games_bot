/** Pan and zoom arithmetic. A view maps map units to screen pixels: screen = map * k + (x, y). */
export interface View {
  k: number
  x: number
  y: number
}
export interface Size {
  w: number
  h: number
}
export interface Limits {
  min: number
  max: number
}

const OVERVIEW_PADDING = 18
/** How far past the map's edge the screen may be dragged. */
const PAN_MARGIN = 32
export const COUNTER_MIN = 24
export const COUNTER_MAX = 40

/** Pixels between two labels at which full counters and most names fit. */
const NAMED_SPACING = 96

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** Counter diameter in pixels. `spacing` is the smallest distance between two label points, in map units. */
export const counterSize = (k: number, spacing: number) => clamp(k * spacing * 0.92, COUNTER_MIN, COUNTER_MAX)

const fitScale = (map: Size, vp: Size) => Math.max(0.05, Math.min((vp.w - 2 * OVERVIEW_PADDING) / map.w, (vp.h - 2 * OVERVIEW_PADDING) / map.h))

export function overviewView(map: Size, vp: Size): View {
  const k = fitScale(map, vp)
  return { k, x: (vp.w - map.w * k) / 2, y: (vp.h - map.h * k) / 2 }
}

/** Far enough in for full-size counters, and filling a good part of the screen's height. */
function openingScale(map: Size, vp: Size, spacing: number) {
  return Math.max(fitScale(map, vp), (COUNTER_MAX + 4) / spacing, Math.min((vp.h * 0.92) / map.h, 0.85))
}

/** `tightest` is the smallest spacing on the map, where it differs from the one a match opens at. */
export function limitsFor(map: Size, vp: Size, spacing: number, tightest = spacing): Limits {
  return { min: fitScale(map, vp), max: Math.max(1.6, openingScale(map, vp, spacing) * 2.5, NAMED_SPACING / tightest) }
}

function clampAxis(offset: number, content: number, screen: number) {
  if (content + 2 * PAN_MARGIN <= screen) return (screen - content) / 2
  return clamp(offset, screen - content - PAN_MARGIN, PAN_MARGIN)
}

export function clampView(v: View, map: Size, vp: Size, limits: Limits): View {
  const k = clamp(v.k, limits.min, limits.max)
  return { k, x: clampAxis(v.x, map.w * k, vp.w), y: clampAxis(v.y, map.h * k, vp.h) }
}

export function centerOn(point: [number, number], k: number, map: Size, vp: Size, limits: Limits): View {
  return clampView({ k, x: vp.w / 2 - point[0] * k, y: vp.h / 2 - point[1] * k }, map, vp, limits)
}

/** The capital keeps at least this far from the screen's edges: room for its counter and a badge. */
const FOCUS_MARGIN = 48
const PLACES = 12

/**
 * Where a match opens: zoomed in at `focus`, and shifted so that as much of the screen as possible
 * is land while `focus` stays visible. `land` is an even sample of the map's land, see land.ts.
 */
export function openingView(map: Size, vp: Size, focus: [number, number], spacing: number, land: [number, number][] = []): View {
  const limits = limitsFor(map, vp, spacing) // The opening is always within these.
  const centred = centerOn(focus, openingScale(map, vp, spacing), map, vp, limits)
  if (!land.length) return centred
  const { k } = centred
  const landShown = (v: View) => {
    let n = 0
    for (const [x, y] of land) {
      const sx = x * k + v.x
      const sy = y * k + v.y
      if (sx >= 0 && sx <= vp.w && sy >= 0 && sy <= vp.h) n++
    }
    return n
  }
  const marginX = Math.min(FOCUS_MARGIN, vp.w / 2)
  const marginY = Math.min(FOCUS_MARGIN, vp.h / 2)
  let best = centred
  // Among equal views the one with the capital nearer the middle wins.
  let bestScore = landShown(centred)
  for (let i = 0; i <= PLACES; i++) {
    for (let j = 0; j <= PLACES; j++) {
      const at = { x: marginX + ((vp.w - 2 * marginX) * i) / PLACES, y: marginY + ((vp.h - 2 * marginY) * j) / PLACES }
      const v = clampView({ k, x: at.x - focus[0] * k, y: at.y - focus[1] * k }, map, vp, limits)
      const sx = focus[0] * k + v.x
      const sy = focus[1] * k + v.y
      if (sx < marginX || sx > vp.w - marginX || sy < marginY || sy > vp.h - marginY) continue
      const off = Math.hypot((sx - vp.w / 2) / vp.w, (sy - vp.h / 2) / vp.h)
      const score = landShown(v) * (1 - 0.08 * off)
      if (score > bestScore) [best, bestScore] = [v, score]
    }
  }
  return best
}

/** Zooms by `factor`, keeping the map point under screen position (px, py) in place. */
export function zoomAt(v: View, factor: number, px: number, py: number, map: Size, vp: Size, limits: Limits): View {
  const k = clamp(v.k * factor, limits.min, limits.max)
  const ratio = k / v.k
  return clampView({ k, x: px - (px - v.x) * ratio, y: py - (py - v.y) * ratio }, map, vp, limits)
}
