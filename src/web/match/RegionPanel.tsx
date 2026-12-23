/** Every region with its bonus, your progress and who holds it. Tapping one shows it on the map. */
import type { GameView, MapDef, PlayerId } from '../../engine/types'
import { t, tx } from '../i18n'
import { CloseIcon } from '../icons'
import { regionTint } from './colors'

/** Who holds a whole region, or null. */
export function holderOf(map: MapDef, view: GameView, region: string): PlayerId | null {
  const owners = new Set(map.territories.filter((x) => x.region === region).map((x) => view.cells[x.id].owner))
  return owners.size === 1 ? [...owners][0] : null
}

interface Props {
  map: MapDef
  view: GameView
  selected: string | null
  onSelect: (id: string | null) => void
  onClose: () => void
}

export function RegionPanel({ map, view, selected, onSelect, onClose }: Props) {
  return (
    <section className="region-panel" aria-label={t('regions')}>
      <header>
        <h2>{t('regions')}</h2>
        <button type="button" className="panel-close" aria-label={t('close')} onClick={onClose}>
          <CloseIcon />
        </button>
      </header>
      <ul>
        {map.regions.map((region, i) => {
          const lands = map.territories.filter((x) => x.region === region.id)
          const mine = lands.filter((x) => view.cells[x.id].owner === view.you).length
          const holder = holderOf(map, view, region.id)
          return (
            <li key={region.id}>
              <button type="button" data-region={region.id} aria-pressed={selected === region.id} onClick={() => onSelect(selected === region.id ? null : region.id)}>
                <span className="region-swatch" style={{ background: regionTint(i) }} />
                <span className="region-name">{tx(region.name)}</span>
                <strong>+{region.bonus}</strong>
                <span className="region-progress">
                  <i style={{ transform: `scaleX(${mine / lands.length})` }} />
                </span>
                <small>{t('regionYours', { n: mine, total: lands.length })}</small>
                <small className={`holder${holder === null ? '' : ` o${holder}`}`}>
                  {holder !== null && <span className="marker" />}
                  {t(holder === null ? 'holderNone' : holder === view.you ? 'holderYou' : 'holderOpponent')}
                </small>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
