/** The player behind on territories picks one of two cards: tap one, then confirm below. */
import type { CardType, GameView } from '../../engine/types'
import { other } from '../../engine/rules'
import { t } from '../i18n'
import { CardFace } from './CardHand'

interface Props {
  view: GameView
  cards: CardType[]
  picked: number | null
  onPick: (index: number) => void
}

export function DrawChoice({ view, cards, picked, onPick }: Props) {
  const count = (seat: 0 | 1) => Object.values(view.cells).filter((c) => c.owner === seat).length
  return (
    <div className="overlay draw-overlay" role="dialog" aria-label={t('drawTitle')}>
      <h2>{t('drawTitle')}</h2>
      <p>{t('drawWhy', { mine: count(view.you), theirs: count(other(view.you)) })}</p>
      <div className="draw-choice">
        {cards.map((card, index) => (
          <button key={card} type="button" className="draw-card" data-card={card} aria-pressed={picked === index} onClick={() => onPick(index)}>
            <CardFace card={card} large />
          </button>
        ))}
      </div>
    </div>
  )
}
