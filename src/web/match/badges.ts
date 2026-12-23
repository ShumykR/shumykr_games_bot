/** Where the chance badges go, and how close the camera must be for all of them to fit. */
import { centerOn, COUNTER_MIN, counterSize, type Limits, type Size, type View } from './viewport'

export interface Box {
  left: number
  right: number
  top: number
  bottom: number
}

type Point = [number, number]

const COUNTER_TINY = 15
const ZOOM_STEP = 1.08

/** Counter diameter on screen. Zoomed out past what full counters fit, they shrink further. */
export const counterPx = (k: number, spacing: number) =>
  k * spacing < COUNTER_MIN ? Math.max(COUNTER_TINY, k * spacing * 1.1) : counterSize(k, spacing)

/** Badges carry text, so they stop shrinking earlier than counters. */
export const badgeScale = (k: number, spacing: number) => Math.max(34, counterSize(k, spacing)) / 40

export const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))

/** The badge of a counter at (x, y), above it or below. */
export function badgeBox(x: number, y: number, scale: number, below: boolean): Box {
  const top = y + (below ? 21 : -43) * scale
  return { left: x - 33 * scale, right: x + 33 * scale, top, bottom: top + 22 * scale }
}

/**
 * Above its counter where possible, else below: the arrangement with the least overlap with the top
 * edge, with `taken` (buttons, counters) and between badges. `clash` is what could not be avoided.
 */
export function placeBadges(points: Point[], taken: Box[], scale: number) {
  const options = points.map(([x, y]) =>
    [false, true].map((flip) => {
      const box = badgeBox(x, y, scale, flip)
      return { flip, box, fixed: taken.reduce((sum, other) => sum + overlap(box, other), box.top < 2 ? 1e6 : 0) }
    }),
  )
  let best: { clash: number; picks: (typeof options)[number] } = { clash: Infinity, picks: [] }
  const picks: (typeof options)[number] = []
  // A selection has few targets, so every arrangement can be tried; "above" goes first and wins ties.
  const search = (i: number, clash: number) => {
    if (clash >= best.clash) return
    if (i === options.length) {
      best = { clash, picks: [...picks] }
      return
    }
    for (const option of options[i]) {
      picks[i] = option
      let cost = option.fixed
      for (let j = 0; j < i; j++) cost += overlap(option.box, picks[j].box)
      search(i + 1, clash + cost)
    }
  }
  search(0, 0)
  return { below: best.picks.map((p) => p.flip), badges: best.picks.map((p) => p.box), clash: best.clash }
}

/** The badges and target counters as a view would show them. */
export function layoutAt(view: View, source: Point, targets: Point[], spacing: number, covers: Box[]) {
  const onScreen = ([x, y]: Point): Point => [x * view.k + view.x, y * view.k + view.y]
  const radius = counterPx(view.k, spacing) / 2
  const around = ([x, y]: Point): Box => ({ left: x - radius, right: x + radius, top: y - radius, bottom: y + radius })
  const points = targets.map(onScreen)
  const counters = points.map(around)
  const placed = placeBadges(points, [...covers, ...counters, around(onScreen(source))], badgeScale(view.k, spacing))
  return { ...placed, counters }
}

/**
 * The view to show a fresh selection with, or null to stay: the source and its targets on screen,
 * and no badge over another badge or a counter. It only ever zooms in.
 */
export function aimView(from: View, source: Point, targets: Point[], map: Size, vp: Size, spacing: number, limits: Limits, covers: Box[]): View | null {
  const all = [source, ...targets]
  const middleOf = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2
  const middle: Point = [middleOf(all.map((p) => p[0])), middleOf(all.map((p) => p[1]))]
  // How much of what must be seen a view hides or piles up; 0 is a clear view.
  const trouble = (v: View) => {
    const { clash, counters } = layoutAt(v, source, targets, spacing, covers)
    const radius = counterPx(v.k, spacing) / 2
    const [x, y] = [source[0] * v.k + v.x, source[1] * v.k + v.y]
    const hidden = [...counters, { left: x - radius, right: x + radius, top: y - radius, bottom: y + radius }].filter(
      (c) => c.left < 4 || c.right > vp.w - 4 || c.top < 4 || c.bottom > vp.h - 4 || covers.some((cover) => overlap(c, cover) > 0),
    ).length
    return clash + hidden * 1e7
  }
  if (!trouble(from)) return null
  let best: View | null = null
  let least = trouble(from)
  for (let k = from.k; ; k = Math.min(limits.max, k * ZOOM_STEP)) {
    const next = centerOn(middle, k, map, vp, limits)
    const left = trouble(next)
    if (!left) return next
    if (left < least) [best, least] = [next, left]
    if (k >= limits.max) return best
  }
}
