/** A drawing on the screen. Only what was added is drawn again, so a busy sheet stays quick. */
import { useEffect, useRef } from 'react'
import { CANVAS, type Drawing } from '../../phone/draw'
import { applyOp, renderDrawing } from './render'

export function Picture({ ops, testid }: { ops: Drawing; testid?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const drawn = useRef<Drawing | null>(null)
  useEffect(() => {
    const ctx = canvas.current!.getContext('2d', { willReadFrequently: true })!
    const before = drawn.current
    if (before && before.length <= ops.length && before.every((op, i) => op === ops[i])) for (const op of ops.slice(before.length)) applyOp(ctx, op)
    else renderDrawing(ctx, ops)
    drawn.current = ops
  }, [ops])
  return <canvas ref={canvas} className="phone-picture" width={CANVAS} height={CANVAS} data-testid={testid} />
}
