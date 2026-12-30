/** The tracing paper: the overheard courses make a shape, and the shape is slid over the chart to see where it fits. */
import { cellAt, col, COLS, district, isSea, offset, row, ROWS, steps } from './sea'
import { damageAt, RANGE } from './rules'
import type { Cell, Heard } from './types'

/** From the last place where the thread was lost: a silent run hides the way, surfacing wipes the track. */
export function segment(heard: Heard[]): Heard[] {
  let from = heard.length - 1
  while (from > 0 && heard[from].t !== 'silent' && heard[from].t !== 'surface') from--
  return heard.slice(Math.max(0, from))
}

/** The track if the boat is now at column `c`, row `r`; it may run over land or off the chart. The present place is last. */
export function traceAt(heard: Heard[], [c, r]: [number, number]): [number, number][] {
  const track: [number, number][] = [[c, r]]
  for (const h of [...segment(heard)].reverse()) {
    if (h.t !== 'course') continue
    const [dc, dr] = offset(h.heading)
    track.unshift([track[0][0] - dc, track[0][1] - dr])
  }
  return track
}

/** Where the end of the track goes with what has just been heard. */
export function advance(fresh: Heard[], [c, r]: [number, number]): [number, number] {
  for (const h of fresh) {
    if (h.t !== 'course') continue
    const [dc, dr] = offset(h.heading)
    c += dc
    r += dr
  }
  return [Math.max(0, Math.min(COLS - 1, c)), Math.max(0, Math.min(ROWS - 1, r))]
}

/** Could the place under the finger be right? Says nothing about any other place. */
export function fits(heard: Heard[], end: [number, number]): boolean {
  const track = traceAt(heard, end)
  if (!track.every(([c, r]) => isSea(c, r))) return false
  if (new Set(track.map(([c, r]) => `${c},${r}`)).size < track.length) return false
  let i = 0
  return segment(heard).every((h) => {
    if (h.t === 'course') i++
    return agrees(h, cellAt(...track[i]))
  })
}

/** Does a boat in this cell explain what was learnt there? */
export function agrees(h: Heard, cell: Cell): boolean {
  switch (h.t) {
    case 'surface':
    case 'district':
      return district(cell) === h.district
    case 'sonar':
      return (h.axis === 'row' ? row(cell) : col(cell)) === h.at
    case 'blast':
      return damageAt(cell, h.cell) === h.damage && (!h.fired || (cell !== h.cell && steps(cell, h.cell) <= RANGE))
    default:
      return true
  }
}
