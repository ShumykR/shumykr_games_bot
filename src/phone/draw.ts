/** A drawing is a list of what the finger did, on a square sheet: small to send and easy to check. */

export const CANVAS = 800
/** The first is the ink, the second the paper. */
export const COLORS = ['#2e2a2b', '#ffffff', '#8a8580', '#e5322d', '#f28c28', '#ffd23f', '#2fa84f', '#35b6e8', '#2457c5', '#8e4ec6', '#f27ba5', '#8b5a2b'] as const
export const WIDTHS = [6, 14, 32] as const
export const MAX_DRAWING_BYTES = 128 * 1024
export const MAX_OPS = 2000
export const MAX_FILLS = 100 // each walks the whole sheet, on every phone that shows the picture

const SHAPES = ['line', 'rect', 'ellipse', 'triangle'] as const
export type Shape = (typeof SHAPES)[number]

export type Op =
  | { t: 'stroke'; c: number; w: number; p: number[] } // c: a colour, w: a width, p: x, y, x, y…
  | { t: 'erase'; w: number; p: number[] }
  | { t: 'fill'; c: number; x: number; y: number }
  | { t: 'shape'; s: Shape; c: number; w: number; filled: boolean; a: [number, number]; b: [number, number] }
  | { t: 'clear' } // an op, so that undo brings the picture back

export type Drawing = Op[]

export const drawingBytes = (d: Drawing): number => JSON.stringify(d).length
/** Small and quick enough to be sent and shown. */
export const drawingFits = (d: Drawing): boolean =>
  d.length <= MAX_OPS && d.filter((op) => op.t === 'fill').length <= MAX_FILLS && drawingBytes(d) <= MAX_DRAWING_BYTES

const isCoordinate = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= CANVAS
const isIndex = (v: unknown, length: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < length
const isPoint = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every(isCoordinate)
const isPath = (v: unknown): v is number[] => Array.isArray(v) && v.length >= 2 && v.length % 2 === 0 && v.every(isCoordinate)

function parseOp(v: unknown): Op | null {
  if (typeof v !== 'object' || v === null) return null
  const { t, c, w, p, x, y, s, filled, a, b } = v as Record<string, unknown>
  switch (t) {
    case 'clear':
      return { t }
    case 'stroke':
      return isIndex(c, COLORS.length) && isIndex(w, WIDTHS.length) && isPath(p) ? { t, c, w, p: [...p] } : null
    case 'erase':
      return isIndex(w, WIDTHS.length) && isPath(p) ? { t, w, p: [...p] } : null
    case 'fill':
      return isIndex(c, COLORS.length) && isCoordinate(x) && isCoordinate(y) ? { t, c, x, y } : null
    case 'shape':
      if (!SHAPES.includes(s as Shape) || !isIndex(c, COLORS.length) || !isIndex(w, WIDTHS.length)) return null
      if (typeof filled !== 'boolean' || !isPoint(a) || !isPoint(b)) return null
      return { t, s: s as Shape, c, w, filled, a: [a[0], a[1]], b: [b[0], b[1]] }
    default:
      return null
  }
}

/** A clean copy, or null. */
export function parseDrawing(v: unknown): Drawing | null {
  if (!Array.isArray(v) || v.length > MAX_OPS) return null
  const ops: Drawing = []
  for (const item of v) {
    const op = parseOp(item)
    if (!op) return null
    ops.push(op)
  }
  return drawingFits(ops) ? ops : null
}
