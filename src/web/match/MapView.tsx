import { memo, useEffect, useMemo } from 'react'
import type { GameEvent, GameView, MapDef, PlayerId } from '../../engine/types'
import { t, tx } from '../i18n'
import { HomeIcon, OverviewIcon } from '../icons'
import { INK, ownerFill, regionTint } from './colors'
import { Counter } from './Counter'
import { landPoints } from './land'
import { seaLinkSegments } from './seaLinks'
import { useCamera } from './useCamera'
import type { View } from './viewport'

/** Screen distance from a counter's centre that still counts as tapping it: a 44 px target. */
const HIT_RADIUS = 22

interface Props {
  map: MapDef
  view: GameView
  source: string | null
  dest: string | null
  targets: { id: string; chance: number }[]
  destinations: string[]
  placements: Record<string, number>
  focus: string | null
  /** The latest event, so the camera can follow the opponent. */
  lastEvent: GameEvent | null
  onTap: (id: string | null) => void
}

/** Smallest distance between two label points: counters this wide never overlap. */
function labelSpacing(map: MapDef): number {
  let best = Infinity
  map.territories.forEach((a, i) => {
    for (const b of map.territories.slice(i + 1)) best = Math.min(best, Math.hypot(a.label[0] - b.label[0], a.label[1] - b.label[1]))
  })
  return best
}

/** Coast, shadow and shore glow never change, so they render once. */
const Coast = memo(function Coast({ map }: { map: MapDef }) {
  const all = map.territories.map((x) => x.path).join('')
  return (
    <g pointerEvents="none">
      <path d={all} className="shore-glow" />
      <path d={all} className="land-shadow" transform="translate(0 9)" />
      <path d={all} className="coastline" />
      <defs>
        {map.territories.map((x) => (
          <clipPath id={`clip-${x.id}`} key={x.id}>
            <path d={x.path} />
          </clipPath>
        ))}
      </defs>
    </g>
  )
})

export function MapView({ map, view, source, dest, targets, destinations, placements, focus, lastEvent, onTap }: Props) {
  const spacing = useMemo(() => labelSpacing(map), [map])
  const byId = useMemo(() => new Map(map.territories.map((x) => [x.id, x])), [map])
  const links = useMemo(() => map.seaLinks.map(([a, b]) => ({ a, b, segments: seaLinkSegments(map, a, b) })), [map])
  const regionIndex = useMemo(() => new Map(map.regions.map((r, i) => [r.id, i])), [map])

  const hitTest = ({ x, y, clientX, clientY }: { x: number; y: number; clientX: number; clientY: number }, camera: View) => {
    const under = document.elementFromPoint(clientX, clientY)
    // A chance badge wins outright; then the nearest counter; then the territory under the finger.
    let id: string | null = under?.closest('.chance')?.getAttribute('data-id') ?? null
    let best = id ? -1 : HIT_RADIUS
    for (const territory of map.territories) {
      const d = Math.hypot(territory.label[0] * camera.k + camera.x - x, territory.label[1] * camera.k + camera.y - y)
      if (d <= best) [id, best] = [territory.id, d]
    }
    id ??= under?.closest('[data-id]')?.getAttribute('data-id') ?? null
    onTap(id)
    return id !== null
  }

  const land = useMemo(() => landPoints(map), [map])
  const camera = useCamera({ map: { w: map.width, h: map.height }, spacing, land, home: byId.get(view.capitals[view.you])!.label, onTap: hitTest })

  useEffect(() => {
    if (!lastEvent || !('player' in lastEvent) || lastEvent.player === view.you) return
    if (lastEvent.t === 'attack' || lastEvent.t === 'maneuver') camera.follow([byId.get(lastEvent.from)!.label, byId.get(lastEvent.to)!.label])
  }, [lastEvent])

  useEffect(() => {
    if (view.current === view.you) camera.restore()
  }, [view.current])

  // Bring the targets of a fresh selection into view.
  useEffect(() => {
    if (source && targets.length) camera.reveal([source, ...targets.map((x) => x.id)].map((id) => byId.get(id)!.label))
  }, [source])

  const chances = new Map(targets.map((x) => [x.id, x.chance]))
  const lit = new Set([source, dest, ...chances.keys(), ...(dest ? [] : destinations)])
  const dimming = source !== null
  const capitalOwner = (id: string): PlayerId | null => (view.capitals[0] === id ? 0 : view.capitals[1] === id ? 1 : null)

  return (
    <div className="map" ref={camera.boxRef} {...camera.handlers} style={{ visibility: camera.ready ? 'visible' : 'hidden' }}>
      <svg className="map-svg" role="img" aria-label={t('mapLabel')}>
        <g ref={camera.sceneRef}>
          <Coast map={map} />
          <g>
            {map.territories.map((x) => (
              <path key={x.id} d={x.path} data-id={x.id} className="land" fill={ownerFill(view.cells[x.id].owner)} />
            ))}
          </g>
          <g pointerEvents="none">
            {map.territories.map((x) => (
              <path key={x.id} d={x.path} className="region-frame" stroke={regionTint(regionIndex.get(x.region)!)} clipPath={`url(#clip-${x.id})`} />
            ))}
            {map.territories.map((x) => (
              <path key={x.id} d={x.path} className="border" />
            ))}
            {dimming && map.territories.filter((x) => !lit.has(x.id)).map((x) => <path key={x.id} d={x.path} className="dim" />)}
            {targets.map((x) => (
              <path key={x.id} d={byId.get(x.id)!.path} className="outline target" />
            ))}
            {!dest && destinations.map((id) => <path key={id} d={byId.get(id)!.path} className="outline target" />)}
            {links.map(({ a, b, segments }) => {
              // Lit when it is the way from the selection to one of its targets.
              const reaches = (id: string) => chances.has(id) || (!dest && destinations.includes(id)) || dest === id
              const active = (source === a && reaches(b)) || (source === b && reaches(a))
              return (
                <g key={`${a}-${b}`} className={`sea-link${active ? ' active' : ''}`} data-link={`${a}-${b}`}>
                  {segments.map(([[x1, y1], [x2, y2]], i) => (
                    <g key={i}>
                      <line className="sea-link-edge" x1={x1} y1={y1} x2={x2} y2={y2} />
                      <line className="sea-link-dash" x1={x1} y1={y1} x2={x2} y2={y2} />
                    </g>
                  ))}
                </g>
              )
            })}
            {[source, dest, view.phase === 'reinforce' ? focus : null].map(
              (id) => id && <path key={id} d={byId.get(id)!.path} className="outline selected" />,
            )}
          </g>
          {map.territories.map((x) => {
            const cell = view.cells[x.id]
            const added = placements[x.id] ?? 0
            const capital = capitalOwner(x.id)
            return (
              <g key={x.id} transform={`translate(${x.label[0]} ${x.label[1]})`}>
                <g className="scaled">
                  <text className="name" y="32">
                    {tx(x.name)}
                  </text>
                  <g
                    key={`${cell.owner}-${cell.units + added}`}
                    className="counter"
                    data-id={x.id}
                    data-owner={cell.owner ?? 'none'}
                    data-units={cell.units + added}
                    data-cap={x.cap}
                  >
                    <Counter
                      owner={cell.owner}
                      units={cell.units}
                      cap={x.cap}
                      capital={capital !== null}
                      fortified={view.fortified.includes(x.id)}
                      added={added}
                    />
                  </g>
                </g>
              </g>
            )
          })}
          {targets.map(({ id, chance }) => (
            <g key={id} transform={`translate(${byId.get(id)!.label.join(' ')})`}>
              <g className="scaled-badge">
                <g className="chance" data-id={id} data-chance={Math.round(chance * 100)}>
                  <path d="M-23 -43h46a9 9 0 0 1 9 9 9 9 0 0 1-9 9h-18l-5 6-5-6h-18a9 9 0 0 1-9-9 9 9 0 0 1 9-9z" fill="#fff" stroke={INK} strokeWidth="2.5" />
                  <text y="-33.5" fill={chance >= 0.6 ? '#1e7a31' : chance >= 0.4 ? INK : '#c4201c'}>
                    {Math.round(chance * 100)}%
                  </text>
                </g>
              </g>
            </g>
          ))}
        </g>
      </svg>
      <button
        type="button"
        className="round-button overview-button"
        aria-label={t(camera.isOverview ? 'zoomHome' : 'overview')}
        onPointerDown={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
        onClick={camera.toggleOverview}
      >
        {camera.isOverview ? <HomeIcon /> : <OverviewIcon />}
      </button>
    </div>
  )
}
