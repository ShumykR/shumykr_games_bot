/** Four short hints during the first match on this device. */
import { useEffect, useState } from 'react'
import type { GameView } from '../../engine/types'
import { t, type TextKey } from '../i18n'
import { read, write } from '../storage'
import type { UiState } from './useMatchUi'

type Step = 'select' | 'chance' | 'maneuver' | 'reinforce'

const TEXT: Record<Step, TextKey> = { select: 'tutorialSelect', chance: 'tutorialChance', maneuver: 'tutorialManeuver', reinforce: 'tutorialReinforce' }
const KEY = 'tutorial'

function stepFor(view: GameView, ui: UiState): Step | null {
  if (view.current !== view.you || ui.card) return null
  if (view.phase === 'attack') return ui.source ? 'chance' : 'select'
  if (view.phase === 'maneuver') return 'maneuver'
  if (view.phase === 'reinforce') return 'reinforce'
  return null
}

export function Tutorial({ view, ui, hidden }: { view: GameView; ui: UiState; hidden: boolean }) {
  const [seen, setSeen] = useState(() => read(KEY)?.split(',') ?? [])
  const save = (next: string[]) => {
    setSeen(next)
    write(KEY, next.join(','))
  }
  // The first match is over: no more hints after it.
  useEffect(() => {
    if (view.phase === 'over' && !seen.includes('done')) save([...seen, 'done'])
  }, [view.phase])

  const step = stepFor(view, ui)
  if (hidden || !step || seen.includes('done') || seen.includes(step)) return null
  return (
    <div className="tutorial" role="status" data-step={step}>
      <p>{t(TEXT[step])}</p>
      <button type="button" onClick={() => save([...seen, step])}>
        {t('gotIt')}
      </button>
    </div>
  )
}
