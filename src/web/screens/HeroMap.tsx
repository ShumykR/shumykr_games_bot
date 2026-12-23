/** The home screen's backdrop: a piece of a real map in the middle of a fight. */
import { memo } from 'react'
import type { PlayerId } from '../../engine/types'
import { getMap, MAP_IDS } from '../../maps'
import { ownerFill } from '../match/colors'
import { Counter } from '../match/Counter'

export const HeroMap = memo(function HeroMap() {
  const map = getMap(MAP_IDS[0])
  // A front line down the middle: one side on each flank, neutral land between them.
  const owner = (x: number): PlayerId | null => (x < map.width * 0.42 ? 1 : x > map.width * 0.58 ? 0 : null)
  const capitals = [0.72, 0.28].map((at) =>
    map.territories.reduce((best, t) => (Math.abs(t.label[0] - map.width * at) < Math.abs(best.label[0] - map.width * at) ? t : best)),
  )
  const size = Math.min(map.width, map.height) * 0.85
  return (
    <svg className="hero-map" viewBox={`${(map.width - size) / 2} ${(map.height - size) / 2} ${size} ${size}`} aria-hidden="true">
      <path d={map.territories.map((x) => x.path).join('')} className="hero-shore" />
      <path d={map.territories.map((x) => x.path).join('')} className="hero-coast" />
      {map.territories.map((x) => (
        <path key={x.id} d={x.path} className="hero-land" fill={ownerFill(owner(x.label[0]))} />
      ))}
      {map.territories.map((x, i) => {
        const who = owner(x.label[0])
        return (
          <g key={x.id} transform={`translate(${x.label[0]} ${x.label[1]}) scale(1.35)`} className="hero-counter">
            <Counter owner={who} units={Math.min(x.cap, who === null ? 1 + (i % 2) : 2 + (i % 3))} cap={x.cap} capital={capitals.includes(x)} fortified={false} added={0} />
          </g>
        )
      })}
    </svg>
  )
})
