/** The chart: one unit of the drawing is a thirtieth of a cell. */
import type { ReactNode, PointerEvent } from 'react'
import { col, row } from '../../sub/sea'
import type { Cell } from '../../sub/types'
import chart from './chart.webp'
import { T } from './text'

export type Point = [number, number]
export const BLUE = '#1d5379'
export const RED = '#c8432d'
export const pointOf = (cell: Cell): Point => [col(cell), row(cell)]
const mid = ([c, r]: Point) => [c * 30 + 15, r * 30 + 15]

export function Track({ points, color, dashed, old }: { points: Point[]; color: string; dashed?: boolean; old?: boolean }) {
  if (points.length < 2) return null
  const d = `M${points.map((p) => mid(p).join(' ')).join('L')}`
  return (
    <g fill="none" strokeLinejoin="round" strokeLinecap="round" opacity={old ? 0.3 : 1}>
      {!dashed && <path d={d} stroke="#f2efe0" strokeWidth="6.500" opacity="0.75" />}
      <path d={d} stroke={color} strokeWidth={dashed ? 4 : 3.2} strokeDasharray={dashed ? '1 8' : undefined} />
    </g>
  )
}

/** Boats differ by their sign, not only by colour: a diamond is ours, a triangle theirs. */
export function BoatMark({ at, from, color, foe }: { at: Point; from?: Point; color: string; foe?: boolean }) {
  const [x, y] = mid(at)
  const angle = from ? (Math.atan2(at[0] - from[0], from[1] - at[1]) * 180) / Math.PI : 0
  return (
    <g className="sub-boat" style={{ transform: `translate(${x}px, ${y}px)` }}>
      <g transform={`rotate(${angle})`}>
        <path d="M0-14C6-9 6 7 2 13l3 2H-5l3-2C-6 7-6-9 0-14Z" fill={color} stroke="#f2efe0" strokeWidth="1.500" />
      </g>
      <path d={foe ? 'M0-4.500L4.500 3.500H-4.500Z' : 'M0-5L4 0L0 5L-4 0Z'} fill="#f2efe0" />
    </g>
  )
}

export function Chart({ children, onPoint, testid }: { children: ReactNode; onPoint?: (kind: 'down' | 'move' | 'up', at: Point, event: PointerEvent) => void; testid?: string }) {
  const at = (e: PointerEvent): Point => {
    const box = e.currentTarget.getBoundingClientRect()
    return [((e.clientX - box.left) / box.width) * 12, ((e.clientY - box.top) / box.height) * 10]
  }
  return (
    <div
      className="sub-chart"
      data-testid={testid}
      onPointerDown={(e) => (e.currentTarget.setPointerCapture(e.pointerId), onPoint?.('down', at(e), e))}
      onPointerMove={(e) => onPoint?.('move', at(e), e)}
      onPointerUp={(e) => onPoint?.('up', at(e), e)}
      onPointerCancel={(e) => onPoint?.('up', at(e), e)}
    >
      <img src={chart} alt="" draggable={false} />
      <svg viewBox="0 0 360 300" role="img" aria-label={T.chart}>
        {children}
      </svg>
    </div>
  )
}
