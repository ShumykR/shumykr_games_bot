/** Where the chance badges go, and how close the camera must be for all of them to fit. */
import type { Spot } from './spacing'
import { centerOn, COUNTER_MAX, COUNTER_MIN, counterSize, type Limits, type Size, type View } from './viewport'

export interface Box {
  left: number
  right: number
  top: number
  bottom: number
}

type Point = [number, number]

/** Smaller than this a number cannot be read, so the counter is left out. */
const COUNTER_TINY = 13
/** A capital's counter is always there, to find it by. */
const CAPITAL_TINY = 17
const BADGE_MIN = 34
const ZOOM_STEP = 1.08

/** Counter diameter on screen, 0 for none. Zoomed out past what full counters fit, they shrink, then go. */
export function counterPx(k: number, spacing: number, capital = false): number {
  const px = k * spacing < COUNTER_MIN ? k * spacing * 1.1 : counterSize(k, spacing)
  if (capital) return Math.max(CAPITAL_TINY, px)
  return px < COUNTER_TINY ? 0 : px
}

export const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))

export type Side = 'above' | 'below' | 'right' | 'left'
const SIDES: Side[] = ['above', 'below', 'right', 'left']
/** Beside a counter it is less clear whose badge it is: coming closer is better, if that helps.
 * Less than any real overlap, and a power of two, so that it subtracts exactly. */
const BESIDE_COST = 1 / 128

/** The badge of a counter at (x, y). Beside it the badge has no pointer. */
export function badgeBox(x: number, y: number, scale: number, side: Side): Box {
  if (side === 'left' || side === 'right') {
    const near = side === 'right' ? x + 21 * scale : x - 71 * scale
    return { left: near, right: near + 50 * scale, top: y - 11 * scale, bottom: y + 11 * scale }
  }
  const top = y + (side === 'below' ? 21 : -43) * scale
  return { left: x - 33 * scale, right: x + 33 * scale, top, bottom: top + 22 * scale }
}

/**
 * Above its counter where possible, else below or beside it: the arrangement with the least overlap with the top
 * edge, with `taken` (buttons, counters) and between badges. `clash` is what could not be avoided.
 */
export function placeBadges(points: Point[], taken: Box[], scale: number) {
  const options = points.map(([x, y]) =>
    SIDES.map((side) => {
      const box = badgeBox(x, y, scale, side)
      return { side, box, beside: side === 'left' || side === 'right' ? BESIDE_COST : 0, fixed: taken.reduce((sum, other) => sum + overlap(box, other), box.top < 2 ? 1e6 : 0) }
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
      let cost = option.fixed + option.beside
      for (let j = 0; j < i; j++) cost += overlap(option.box, picks[j].box)
      search(i + 1, clash + cost)
    }
  }
  search(0, 0)
  const beside = best.picks.reduce((sum, p) => sum + p.beside, 0)
  return { sides: best.picks.map((p) => p.side), badges: best.picks.map((p) => p.box), clash: best.clash - beside, beside }
}

/** The badges and target counters as a view would show them. */
export function layoutAt(view: View, source: Spot, targets: Spot[], covers: Box[]) {
  const onScreen = ([x, y]: Point): Point => [x * view.k + view.x, y * view.k + view.y]
  const around = ({ at, spacing }: Spot): Box => {
    const [x, y] = onScreen(at)
    const radius = counterPx(view.k, spacing) / 2
    return { left: x - radius, right: x + radius, top: y - radius, bottom: y + radius }
  }
  const counters = targets.map(around)
  // Badges carry text, so they stop shrinking earlier than counters; all have one size, to clear the largest counter.
  const scale = Math.max(BADGE_MIN, ...targets.map((t) => counterPx(view.k, t.spacing))) / COUNTER_MAX
  const placed = placeBadges(targets.map((t) => onScreen(t.at)), [...covers, ...counters, around(source)], scale)
  return { ...placed, counters, source: around(source), scale }
}

/**
 * The view to show a fresh selection with, or null to stay: the source and its targets on screen,
 * and no badge over another badge or a counter. It only ever zooms in.
 */
export function aimView(from: View, source: Spot, targets: Spot[], map: Size, vp: Size, limits: Limits, covers: Box[]): View | null {
  const best = clearest(from, source, targets, map, vp, limits, covers)
  if (!best || !best.trouble) return best?.view ?? null
  // The way over the map's edge ends on its far side: better to see the neighbours on this one well.
  const near = targets.filter((t) => Math.abs(t.at[0] - source.at[0]) <= map.w / 2)
  if (!near.length || near.length === targets.length) return best.view
  return clearest(from, source, near, map, vp, limits, covers)?.view ?? null
}

/** The first view with nothing hidden or piled up, else the least bad; null when `from` cannot be improved. */
function clearest(from: View, source: Spot, targets: Spot[], map: Size, vp: Size, limits: Limits, covers: Box[]): { view: View; trouble: number } | null {
  const all = [source, ...targets].map((s) => s.at)
  const middleOf = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2
  const middle: Point = [middleOf(all.map((p) => p[0])), middleOf(all.map((p) => p[1]))]
  // How much of what must be seen a view hides or piles up; 0 is a clear view.
  const trouble = (v: View) => {
    const { clash, beside, counters, source: own } = layoutAt(v, source, targets, covers)
    const hidden = [...counters, own].filter(
      (c) => c.left === c.right || c.left < 4 || c.right > vp.w - 4 || c.top < 4 || c.bottom > vp.h - 4 || covers.some((cover) => overlap(c, cover) > 0),
    ).length
    return clash + beside + hidden * 1e7
  }
  if (!trouble(from)) return null
  let best: { view: View; trouble: number } | null = null
  let least = trouble(from)
  for (let k = from.k; ; k = Math.min(limits.max, k * ZOOM_STEP)) {
    const next = centerOn(middle, k, map, vp, limits)
    const left = trouble(next)
    if (left < least) {
      best = { view: next, trouble: left }
      least = left
    }
    if (!left) return best
    if (k >= limits.max) return best
  }
}
