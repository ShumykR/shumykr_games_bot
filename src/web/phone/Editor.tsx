/** The drawing tools: a sheet, twelve colours, and what the finger does. */
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { CANVAS, COLORS, WIDTHS, type Drawing, type Op, type Shape } from '../../phone/draw'
import { Picture } from './Canvas'
import { addOp, thin } from './editor'
import { applyOp } from './render'
import { T } from './text'

type Tool = 'pen' | 'erase' | 'fill' | 'shape'

const Icon = ({ children }: { children: ReactNode }) => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
)
const SHAPE_ICONS: Record<Shape, ReactNode> = {
  line: <path d="M5 19 19 5" />,
  rect: <rect x="4" y="6" width="16" height="12" />,
  ellipse: <ellipse cx="12" cy="12" rx="9" ry="7" />,
  triangle: <path d="M12 4 21 20H3Z" />,
}
const PEN = <path d="M4 20l1-4L16 5l3 3L8 19ZM14 7l3 3" />
const ERASER = <path d="M9 19 4 14 14 4l6 6-9 9H9Zm0 0h11M8 10l6 6" />
const BUCKET = <path d="m5 11 7-7 7 7-7 7ZM5 11h14M20 16s2 2.5 0 4-2-1.5 0-4Z" />
const UNDO = <path d="M9 7 4 12l5 5M4 12h10a5 5 0 0 1 0 10" transform="translate(0 -3)" />
const TRASH = <path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13" />

export function Editor({ initial, disabled, onChange }: { initial: Drawing; disabled: boolean; onChange: (ops: Drawing) => void }) {
  const [ops, setOps] = useState(initial)
  const [tool, setTool] = useState<Tool>('pen')
  const [shape, setShape] = useState<Shape>('rect')
  const [filled, setFilled] = useState(false)
  const [color, setColor] = useState(0)
  const [width, setWidth] = useState(0)
  const [shapes, setShapes] = useState(false)
  const [full, setFull] = useState(false)
  const live = useRef<HTMLCanvasElement>(null)
  const touch = useRef<{ id: number; points: number[] } | null>(null)

  const change = (next: Drawing) => {
    setOps(next)
    onChange(next)
  }
  const add = (op: Op) => {
    const next = addOp(ops, op)
    setFull(next.refused)
    if (next.ops !== ops) change(next.ops)
  }
  const wipeLive = () => live.current!.getContext('2d')!.clearRect(0, 0, CANVAS, CANVAS)

  const point = (e: PointerEvent): [number, number] => {
    const box = live.current!.getBoundingClientRect()
    const scale = (v: number) => Math.max(0, Math.min(CANVAS, Math.round(v * (CANVAS / box.width))))
    return [scale(e.clientX - box.left), scale(e.clientY - box.top)]
  }
  /** What the finger has made so far; null for a shape that was only tapped. */
  const made = (points: number[]): Op | null => {
    if (tool === 'pen') return { t: 'stroke', c: color, w: width, p: thin(points) }
    if (tool === 'erase') return { t: 'erase', w: width, p: thin(points) }
    const [ax, ay] = points
    const [bx, by] = points.slice(-2)
    return Math.hypot(bx - ax, by - ay) < 8 ? null : { t: 'shape', s: shape, c: color, w: width, filled: filled && shape !== 'line', a: [ax, ay], b: [bx, by] }
  }

  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    if (disabled || touch.current) return
    setShapes(false)
    const [x, y] = point(e)
    if (tool === 'fill') return add({ t: 'fill', c: color, x: Math.min(x, CANVAS - 1), y: Math.min(y, CANVAS - 1) })
    e.currentTarget.setPointerCapture(e.pointerId)
    touch.current = { id: e.pointerId, points: [x, y] }
    move(e)
  }
  const move = (e: PointerEvent) => {
    const t = touch.current
    if (!t || t.id !== e.pointerId) return
    const next = point(e)
    if (tool === 'shape') t.points = [t.points[0], t.points[1], ...next]
    else if (next[0] !== t.points[t.points.length - 2] || next[1] !== t.points[t.points.length - 1]) t.points.push(...next)
    wipeLive()
    const op = made(t.points)
    // The paper is white, so the eraser can be shown as white paint over it.
    if (op) applyOp(live.current!.getContext('2d')!, op)
  }
  const finish = () => {
    const t = touch.current
    if (!t) return
    touch.current = null
    wipeLive()
    const op = made(t.points)
    if (op) add(op)
  }
  const up = (e: PointerEvent) => {
    if (touch.current?.id === e.pointerId) finish()
  }
  // Time is up, or «done» was pressed with another finger: what is under this one counts.
  useEffect(() => {
    if (disabled) finish()
  }, [disabled])

  const button = (name: string, on: boolean, run: () => void, icon: ReactNode, testid?: string) => (
    <button type="button" className={on ? 'tool on' : 'tool'} aria-label={name} aria-pressed={on} disabled={disabled} data-testid={testid} onClick={run}>
      <Icon>{icon}</Icon>
    </button>
  )
  const pick = (next: Tool) => () => {
    setTool(next)
    setShapes(false)
  }
  return (
    <div className="phone-editor">
      <div className="phone-sheet">
        <div className="phone-paper">
          <Picture ops={ops} testid="phone-canvas" />
          <canvas
            ref={live}
            className="phone-picture phone-live"
            width={CANVAS}
            height={CANVAS}
            data-testid="phone-live"
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
          />
        </div>
        {full && (
          <p className="phone-full" role="status">
            {T.sheetFull}
          </p>
        )}
      </div>
      <div className="phone-tools">
        {shapes && (
          <div className="phone-shapes">
            {(Object.keys(SHAPE_ICONS) as Shape[]).map((s) => (
              <button key={s} type="button" className={shape === s ? 'tool on' : 'tool'} aria-label={T.shapes[s]} data-testid={`shape-${s}`} onClick={() => (setShape(s), setShapes(false))}>
                <Icon>{SHAPE_ICONS[s]}</Icon>
              </button>
            ))}
            <label className="phone-filled">
              <input type="checkbox" checked={filled} onChange={(e) => setFilled(e.target.checked)} />
              {T.filled}
            </label>
          </div>
        )}
        <div className="phone-colors">
          {COLORS.map((hex, i) => (
            <button key={hex} type="button" className={color === i ? 'swatch on' : 'swatch'} style={{ background: hex }} aria-label={T.colors[i]} aria-pressed={color === i} disabled={disabled} onClick={() => setColor(i)} />
          ))}
        </div>
        <div className="phone-toolbar">
          {button(T.pen, tool === 'pen', pick('pen'), PEN, 'tool-pen')}
          {button(T.eraser, tool === 'erase', pick('erase'), ERASER, 'tool-erase')}
          {button(T.fill, tool === 'fill', pick('fill'), BUCKET, 'tool-fill')}
          {button(T.shape, tool === 'shape', () => (setTool('shape'), setShapes((open) => !open)), SHAPE_ICONS[shape], 'tool-shape')}
          <button type="button" className="tool" aria-label={T.width} disabled={disabled} onClick={() => setWidth((width + 1) % WIDTHS.length)}>
            <i className="phone-width" style={{ width: 8 + width * 8, height: 8 + width * 8 }} />
          </button>
          {button(T.undo, false, () => (setFull(false), ops.length && change(ops.slice(0, -1))), UNDO, 'tool-undo')}
          {button(T.clear, false, () => add({ t: 'clear' }), TRASH, 'tool-clear')}
        </div>
      </div>
    </div>
  )
}
