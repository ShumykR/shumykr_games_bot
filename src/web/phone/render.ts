/** Puts a drawing on a canvas of CANVAS by CANVAS. */
import { CANVAS, COLORS, WIDTHS, type Drawing, type Op } from '../../phone/draw'
import { floodFill } from './fill'

const PAPER = COLORS[1]
const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]

function path(ctx: CanvasRenderingContext2D, points: number[], color: string, width: number): void {
  ctx.strokeStyle = ctx.fillStyle = color
  ctx.lineWidth = width
  ctx.beginPath()
  if (points.length === 2) {
    ctx.arc(points[0], points[1], width / 2, 0, 2 * Math.PI)
    return ctx.fill()
  }
  ctx.moveTo(points[0], points[1])
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1])
  ctx.stroke()
}

export function applyOp(ctx: CanvasRenderingContext2D, op: Op): void {
  ctx.lineCap = ctx.lineJoin = 'round'
  switch (op.t) {
    case 'clear':
      ctx.fillStyle = PAPER
      return ctx.fillRect(0, 0, CANVAS, CANVAS)
    case 'stroke':
      return path(ctx, op.p, COLORS[op.c], WIDTHS[op.w])
    case 'erase':
      return path(ctx, op.p, PAPER, WIDTHS[op.w])
    case 'fill': {
      const image = ctx.getImageData(0, 0, CANVAS, CANVAS)
      floodFill(image.data, CANVAS, CANVAS, op.x, op.y, rgb(COLORS[op.c]))
      return ctx.putImageData(image, 0, 0)
    }
    case 'shape': {
      const [ax, ay] = op.a
      const [bx, by] = op.b
      ctx.strokeStyle = ctx.fillStyle = COLORS[op.c]
      ctx.lineWidth = WIDTHS[op.w]
      ctx.beginPath()
      if (op.s === 'line') {
        ctx.moveTo(ax, ay)
        ctx.lineTo(bx, by)
        return ctx.stroke()
      }
      if (op.s === 'rect') ctx.rect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay))
      else if (op.s === 'ellipse') ctx.ellipse((ax + bx) / 2, (ay + by) / 2, Math.abs(bx - ax) / 2, Math.abs(by - ay) / 2, 0, 0, 2 * Math.PI)
      else {
        ctx.moveTo((ax + bx) / 2, Math.min(ay, by))
        ctx.lineTo(Math.max(ax, bx), Math.max(ay, by))
        ctx.lineTo(Math.min(ax, bx), Math.max(ay, by))
        ctx.closePath()
      }
      if (op.filled) ctx.fill()
      return ctx.stroke()
    }
  }
}

export function renderDrawing(ctx: CanvasRenderingContext2D, ops: Drawing): void {
  applyOp(ctx, { t: 'clear' })
  for (const op of ops) applyOp(ctx, op)
}
