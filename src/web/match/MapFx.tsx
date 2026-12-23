/** One-off effects drawn on the map while a stage of the playback lasts. Transforms and opacity only. */
import { useLayoutEffect, useRef } from 'react'
import type { MapDef, PlayerId } from '../../engine/types'
import { ownerFill } from './colors'
import { Counter } from './Counter'
import { ringsOf } from './land'
import type { Frame } from './playback'
import type { Segment } from './seaLinks'

type Point = [number, number]
type Active = NonNullable<Frame['fx']>

export interface Links {
  a: string
  b: string
  segments: Segment[]
}

/** The way a unit walks: straight, or over the sea link's shores. */
function route(map: MapDef, links: Links[], from: string, to: string, airborne: boolean): Point[] {
  const at = (id: string) => map.territories.find((x) => x.id === id)!.label
  const link = links.find((l) => (l.a === from && l.b === to) || (l.a === to && l.b === from))
  if (airborne || !link || link.segments.length !== 1) {
    if (!airborne) return [at(from), at(to)]
    const [x1, y1] = at(from)
    const [x2, y2] = at(to)
    return [at(from), [(x1 + x2) / 2, (y1 + y2) / 2 - Math.hypot(x2 - x1, y2 - y1) * 0.3], at(to)]
  }
  const [p, q] = link.segments[0]
  const shores: Point[] = link.a === from ? [p, q] : [q, p]
  return [at(from), ...shores, at(to)]
}

/** A few small units marching along the route. */
function Travel({ points, player, count, ms }: { points: Point[]; player: PlayerId; count: number; ms: number }) {
  const group = useRef<SVGGElement>(null)
  const units = Math.max(1, Math.min(3, count))
  useLayoutEffect(() => {
    // Offsets along the route are proportional to distance, so the pace is even.
    const lengths = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]))
    const total = lengths.reduce((a, b) => a + b, 0) || 1
    let walked = 0
    const keyframes = points.map(([x, y], i) => {
      if (i) walked += lengths[i - 1]
      return { transform: `translate(${x}px, ${y}px)`, offset: Math.min(1, walked / total) }
    })
    const lag = ms * 0.12
    group.current?.querySelectorAll<SVGGElement>(':scope > g').forEach((unit, i) => {
      unit.animate(keyframes, { duration: ms - lag * (units - 1), delay: lag * i, fill: 'both', easing: 'ease-in-out' })
    })
  }, [])
  return (
    <g ref={group} pointerEvents="none">
      {Array.from({ length: units }, (_, i) => (
        <g key={i}>
          <g className="scaled">
            <g className="traveller">
              <Counter owner={player} units={null} cap={0} capital={false} fortified={false} added={0} />
            </g>
          </g>
        </g>
      ))}
    </g>
  )
}

/** The fill-level effect: it sits between the land and the borders. */
export function SweepFx({ map, fx }: { map: MapDef; fx: Active | null }) {
  if (fx?.kind !== 'capture') return null
  const target = map.territories.find((x) => x.id === fx.to)!
  const [x, y] = map.territories.find((x) => x.id === fx.from)!.label
  const radius = Math.max(...ringsOf(target.path).flat().map(([px, py]) => Math.hypot(px - x, py - y)))
  return (
    <g key={fx.id} pointerEvents="none" clipPath={`url(#clip-${target.id})`}>
      <path d={target.path} fill={ownerFill(fx.old)} />
      <circle className="sweep" cx={x} cy={y} r={radius} fill={ownerFill(fx.player)} style={{ animationDuration: `${Math.min(fx.ms, 450)}ms` }} />
    </g>
  )
}

/** Effects above the counters. */
export function TopFx({ map, links, fx }: { map: MapDef; links: Links[]; fx: Active | null }) {
  if (!fx) return null
  const at = (id: string) => map.territories.find((x) => x.id === id)!.label
  const pop = (id: string, content: string, tone: string, key: string | number) => (
    <g key={key} transform={`translate(${at(id).join(' ')})`} pointerEvents="none">
      <g className="scaled">
        <g className={`floater ${tone}`} style={{ animationDuration: `${fx.ms}ms` }}>
          <text y="-30">{content}</text>
        </g>
      </g>
    </g>
  )
  const ring = (id: string, tone: string, key: string | number) => (
    <g key={key} transform={`translate(${at(id).join(' ')})`} pointerEvents="none">
      <g className="scaled">
        <circle className={`ring ${tone}`} r="26" style={{ animationDuration: `${fx.ms}ms` }} />
      </g>
    </g>
  )

  switch (fx.kind) {
    case 'travel':
      return <Travel key={fx.id} points={route(map, links, fx.from, fx.to, fx.airborne)} player={fx.player} count={fx.count} ms={fx.ms} />
    case 'capture':
      return fx.capital ? (
        <g key={fx.id}>
          {ring(fx.to, 'gold', 'a')}
          {ring(fx.to, 'gold late', 'b')}
        </g>
      ) : (
        ring(fx.to, '', fx.id)
      )
    case 'repel':
      return ring(fx.to, 'white', fx.id)
    case 'arrive':
      return ring(fx.to, '', fx.id)
    case 'reinforce':
      return <g key={fx.id}>{Object.entries(fx.placements).map(([id, n]) => pop(id, `+${n}`, 'good', id))}</g>
    case 'card': {
      // Only fortify and sabotage reach here: the other targeted card is an attack.
      const content = fx.card === 'sabotage' ? '−1' : '+1'
      return (
        <g key={fx.id}>
          {ring(fx.target, fx.card === 'sabotage' ? 'bad' : 'shield', 'r')}
          {pop(fx.target, content, fx.card === 'sabotage' ? 'bad' : 'shield', 'p')}
        </g>
      )
    }
    default:
      return null
  }
}
