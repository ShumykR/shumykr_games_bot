import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { GameView, MapDef, PlayerId } from '../../engine/types'
import { t, tx } from '../i18n'
import { HomeIcon, OverviewIcon } from '../icons'
import { INK, ownerFill, regionTint } from './colors'
import { Counter } from './Counter'
import { landPoints, ringsOf } from './land'
import { SweepFx, TopFx } from './MapFx'
import type { Frame } from './playback'
import { holderOf } from './RegionPanel'
import { seaLinkSegments } from './seaLinks'
import { counterPx } from './badges'
import { roomOf, spotsOf } from './spacing'
import { useCamera } from './useCamera'
import type { View } from './viewport'

/** Screen distance from a counter's centre that still counts as tapping it: a 44 px target. */
const HIT_RADIUS = 22
const CELEBRATE_MS = 1800

interface Props {
  map: MapDef
  view: GameView
  fx: Frame['fx']
  source: string | null
  dest: string | null
  targets: { id: string; chance: number }[]
  destinations: string[]
  /** What a targeted card can be aimed at. */
  pickable: string[]
  aiming: boolean
  placements: Record<string, number>
  focus: string | null
  /** The region picked in the panel. */
  region: string | null
  onTap: (id: string | null) => void
}

/** Haptic ticks and region celebrations, from what changed on the board. */
function useChanges(map: MapDef, view: GameView) {
  const before = useRef(view)
  const [won, setWon] = useState<{ id: string; player: PlayerId; key: number } | null>(null)
  useEffect(() => {
    const old = before.current
    before.current = view
    const ids = Object.keys(view.cells)
    const changed = (was: boolean) => ids.some((id) => (old.cells[id].owner === view.you) === was && (view.cells[id].owner === view.you) !== was)
    if (changed(true)) navigator.vibrate?.([60, 40, 60])
    else if (changed(false)) navigator.vibrate?.(30)
    for (const region of map.regions) {
      const player = holderOf(map, view, region.id)
      if (player !== null && holderOf(map, old, region.id) !== player) setWon((w) => ({ id: region.id, player, key: (w?.key ?? 0) + 1 }))
    }
  }, [view.cells])
  useEffect(() => {
    if (!won) return
    const id = setTimeout(() => setWon(null), CELEBRATE_MS)
    return () => clearTimeout(id)
  }, [won])
  return won
}

/** Coast, shadow and shore glow never change, so they render once. */
const Coast = memo(function Coast({ map }: { map: MapDef }) {
  const all = map.territories.map((x) => x.path).join('')
  return (
    <g pointerEvents="none">
      <path d={all} className="shore-glow" />
      <path d={all} className="land-shadow" />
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

function RegionWon({ map, won }: { map: MapDef; won: { id: string; player: PlayerId } }) {
  const region = map.regions.find((r) => r.id === won.id)!
  const lands = map.territories.filter((x) => x.region === won.id)
  const x = lands.reduce((sum, l) => sum + l.label[0], 0) / lands.length
  const y = lands.reduce((sum, l) => sum + l.label[1], 0) / lands.length
  const text = t('regionWon', { name: tx(region.name), n: region.bonus })
  const width = text.length * 9.5 + 24
  return (
    <g pointerEvents="none">
      {lands.map((l) => (
        <path key={l.id} d={l.path} className="region-flash" />
      ))}
      <g transform={`translate(${x} ${y})`}>
        <g className="scaled">
          <g className={`region-won o${won.player}`}>
            <rect x={-width / 2} y="-18" width={width} height="36" rx="18" />
            <text y="1">{text}</text>
          </g>
        </g>
      </g>
    </g>
  )
}

export function MapView({ map, view, fx, source, dest, targets, destinations, pickable, aiming, placements, focus, region, onTap }: Props) {
  const spots = useMemo(() => spotsOf(map), [map])
  const room = useMemo(() => roomOf(map, spots), [map, spots])
  const byId = useMemo(() => new Map(map.territories.map((x) => [x.id, x])), [map])
  const links = useMemo(() => map.seaLinks.map(([a, b]) => ({ a, b, segments: seaLinkSegments(map, a, b) })), [map])
  const regionIndex = useMemo(() => new Map(map.regions.map((r, i) => [r.id, i])), [map])

  const hitTest = ({ x, y, clientX, clientY }: { x: number; y: number; clientX: number; clientY: number }, camera: View) => {
    const under = document.elementFromPoint(clientX, clientY)
    // A chance badge wins outright; then the nearest counter; then the territory under the finger.
    let id: string | null = under?.closest('.chance')?.getAttribute('data-id') ?? null
    let best = id ? -1 : HIT_RADIUS
    for (const territory of map.territories) {
      if (!counterPx(camera.k, spots.get(territory.id)!.spacing, view.capitals.includes(territory.id))) continue
      const d = Math.hypot(territory.label[0] * camera.k + camera.x - x, territory.label[1] * camera.k + camera.y - y)
      if (d <= best) [id, best] = [territory.id, d]
    }
    id ??= under?.closest('[data-id]')?.getAttribute('data-id') ?? null
    onTap(id)
    return id !== null
  }

  const land = useMemo(() => landPoints(map), [map])
  const camera = useCamera({ map: { w: map.width, h: map.height }, spots, room, land, home: byId.get(view.capitals[view.you])!.label, onTap: hitTest })

  // Capitals go on top: far out, their counters are larger than the room they have.
  const byDepth = useMemo(() => [...map.territories].sort((a, b) => Number(view.capitals.includes(a.id)) - Number(view.capitals.includes(b.id))), [map, view.capitals[0], view.capitals[1]])

  const won = useChanges(map, view)

  // Follow the opponent's moves.
  useEffect(() => {
    const move = fx?.kind === 'dice' ? fx.event : fx?.kind === 'travel' || fx?.kind === 'card' ? fx : null
    if (!move || move.player === view.you) return
    const places = 'target' in move ? [move.target] : [move.from, move.to]
    camera.follow(places.map((id) => byId.get(id)!.label))
  }, [fx?.id])

  const lands = region ? map.territories.filter((x) => x.region === region) : []
  useEffect(() => {
    // The panel's height, so that the framed region stays in sight above it.
    const panel = document.querySelector<HTMLElement>('.region-panel')?.offsetHeight ?? 0
    if (region) camera.frame(lands.flatMap((x) => ringsOf(x.path).flat()), panel)
  }, [region])

  useEffect(() => {
    if (view.current === view.you) camera.restore()
  }, [view.current])

  // Bring the targets of a fresh selection into view.
  useEffect(() => {
    if (source && targets.length) camera.aim(source, targets.map((x) => x.id))
  }, [source])

  // Badges are placed by the camera; new ones need placing too.
  useLayoutEffect(() => camera.placeBadges())

  const chances = new Map(targets.map((x) => [x.id, x.chance]))
  const lit = new Set(region ? lands.map((x) => x.id) : [source, dest, ...chances.keys(), ...pickable, ...(dest ? [] : destinations)])
  const dimming = region !== null || source !== null || aiming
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
          <SweepFx map={map} fx={fx} />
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
            {pickable.map((id) => (
              <path key={id} d={byId.get(id)!.path} className="outline target" />
            ))}
            {lands.map((x) => (
              <path key={x.id} d={x.path} className="outline region-lit" />
            ))}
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
          {byDepth.map((x) => {
            const cell = view.cells[x.id]
            const added = placements[x.id] ?? 0
            const capital = capitalOwner(x.id)
            return (
              <g key={x.id} transform={`translate(${x.label[0]} ${x.label[1]})`}>
                <g className="scaled spot" data-spot={x.id} data-capital={capital === null ? undefined : ''}>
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
                    data-fortified={view.fortified.includes(x.id) || undefined}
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
                <g className="chance" data-id={id} data-chance={Math.round(chance * 100)} data-from={source!}>
                  <path d="M-23 -43h46a9 9 0 0 1 9 9 9 9 0 0 1-9 9h-18l-5 6-5-6h-18a9 9 0 0 1-9-9 9 9 0 0 1 9-9z" fill="#fff" stroke={INK} strokeWidth="2.5" />
                  <rect x="-23.5" y="-43" width="47" height="19" rx="9.5" fill="#fff" stroke={INK} strokeWidth="2.5" />
                  <text y="-33.5" fill={chance >= 0.6 ? '#1e7a31' : chance >= 0.4 ? INK : '#c4201c'}>
                    {Math.round(chance * 100)}%
                  </text>
                </g>
              </g>
            </g>
          ))}
          <TopFx map={map} links={links} fx={fx} />
          {won && <RegionWon key={won.key} map={map} won={won} />}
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
