/** Where the next reinforcements come from, line by line. Mirrors the engine's incomeFor. */
import { incomeParts } from '../../engine'
import { CONFIG } from '../../engine/config'
import type { GameView, L10n, MapDef, PlayerId } from '../../engine/types'

export type IncomeLine =
  | { kind: 'territories'; count: number; value: number }
  | { kind: 'region'; name: L10n; value: number }
  | { kind: 'catchUp' | 'capital' | 'minimum' | 'mobilize'; value: number }

export function incomeBreakdown(map: MapDef, view: GameView, seat: PlayerId): { items: IncomeLine[]; total: number } {
  const owns = (id: string) => view.cells[id].owner === seat
  const count = Object.keys(view.cells).filter(owns).length
  const parts = incomeParts(map, view, seat)
  const items: IncomeLine[] = [{ kind: 'territories', count, value: parts.territories }]
  for (const region of map.regions) {
    const inRegion = map.territories.filter((t) => t.region === region.id)
    if (inRegion.length && inRegion.every((t) => owns(t.id))) items.push({ kind: 'region', name: region.name, value: region.bonus })
  }
  if (parts.catchUp) items.push({ kind: 'catchUp', value: parts.catchUp })
  if (parts.capitalLoss) items.push({ kind: 'capital', value: parts.capitalLoss })
  const sum = () => items.reduce((total, x) => total + x.value, 0)
  if (sum() < CONFIG.minIncome) items.push({ kind: 'minimum', value: CONFIG.minIncome - sum() })
  if (view.mobilize && view.current === seat) items.push({ kind: 'mobilize', value: CONFIG.mobilizeBonus })
  return { items, total: sum() }
}
