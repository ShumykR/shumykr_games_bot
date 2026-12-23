import { memo } from 'react'
import type { MapId } from '../../engine/types'
import { getMap } from '../../maps'
import { regionTint } from '../match/colors'

/** The real map in miniature, painted by region. */
export const MapPreview = memo(function MapPreview({ id }: { id: MapId }) {
  const map = getMap(id)
  const region = new Map(map.regions.map((r, i) => [r.id, i]))
  return (
    <svg className={`map-preview${map.territories.length > 60 ? ' fine' : ''}`} viewBox={`-20 -20 ${map.width + 40} ${map.height + 40}`} aria-hidden="true">
      <path d={map.territories.map((x) => x.path).join('')} className="preview-coast" />
      {map.territories.map((x) => (
        <g key={x.id}>
          <path d={x.path} fill="#fff8ec" />
          <path d={x.path} className="preview-land" fill={regionTint(region.get(x.region)!)} />
        </g>
      ))}
    </svg>
  )
})
