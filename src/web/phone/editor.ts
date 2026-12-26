/** The steps of editing a drawing, apart from the screen. */
import { drawingBytes, MAX_DRAWING_BYTES, MAX_OPS, type Drawing, type Op } from '../../phone/draw'

const MIN_GAP = 3

/** `refused`: the sheet is full, and stays as it was. */
export function addOp(ops: Drawing, op: Op): { ops: Drawing; refused: boolean } {
  if (op.t === 'clear' && (!ops.length || ops[ops.length - 1].t === 'clear')) return { ops, refused: false }
  const next = [...ops, op]
  return next.length > MAX_OPS || drawingBytes(next) > MAX_DRAWING_BYTES ? { ops, refused: true } : { ops: next, refused: false }
}

/** Drops points too close to matter; the ends stay. */
export function thin(points: number[]): number[] {
  const kept = points.slice(0, 2)
  for (let i = 2; i < points.length; i += 2) {
    const far = Math.hypot(points[i] - kept[kept.length - 2], points[i + 1] - kept[kept.length - 1]) >= MIN_GAP
    if (far || i === points.length - 2) kept.push(points[i], points[i + 1])
  }
  return kept
}
