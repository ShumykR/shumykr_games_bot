import type { MapDef } from '../../engine/types'
import { t, tx } from '../i18n'
import { MinusIcon, PlusIcon } from '../icons'

interface Props {
  map: MapDef
  focus: string | null
  added: number
  left: number
  /** Nothing left to place, or nowhere to put it. */
  done: boolean
  onStep: (delta: 1 | -1) => void
  onAuto: () => void
}

export function Stepper({ value, label, onStep, canLess, canMore }: { value: string; label: string; onStep: (d: 1 | -1) => void; canLess: boolean; canMore: boolean }) {
  return (
    <div className="stepper">
      <button type="button" className="step-button" aria-label={t('less')} disabled={!canLess} onClick={() => onStep(-1)}>
        <MinusIcon />
      </button>
      <div className="step-value">
        <strong>{value}</strong>
        <small>{label}</small>
      </div>
      <button type="button" className="step-button" aria-label={t('more')} disabled={!canMore} onClick={() => onStep(1)}>
        <PlusIcon />
      </button>
    </div>
  )
}

export function ReinforceControls({ map, focus, added, left, done, onStep, onAuto }: Props) {
  const territory = map.territories.find((x) => x.id === focus)
  return (
    <>
      <Stepper
        value={territory ? `+${added}` : String(left)}
        label={territory ? tx(territory.name) : t('toPlace')}
        onStep={onStep}
        canLess={added > 0}
        canMore={!!territory && left > 0}
      />
      <button type="button" className="auto-button" disabled={done} onClick={onAuto}>
        {t('auto')}
      </button>
    </>
  )
}
