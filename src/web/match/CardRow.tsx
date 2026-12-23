import type { Action, CardType, GameView } from '../../engine/types'
import { cardInfoKey, t } from '../i18n'
import { CardIcon } from '../icons'

/** Cards that need no target. Targeted ones are shown but cannot be played yet. */
const UNTARGETED: CardType[] = ['assault', 'retreat', 'mobilize']

export function playable(view: GameView, card: CardType): boolean {
  if (view.current !== view.you || view.cardPlayed || !UNTARGETED.includes(card)) return false
  if (card === 'mobilize') return view.phase === 'attack' || view.phase === 'maneuver' || view.phase === 'reinforce'
  return view.phase === 'attack'
}

export function CardRow({ view, cards, act }: { view: GameView; cards: CardType[]; act: (a: Action) => void }) {
  const active = (['assault', 'retreat', 'mobilize'] as const).filter((card) => view[card] && view.current === view.you)
  return (
    <>
      {active.map((card) => (
        <span key={card} className="card-active">
          <CardIcon card={card} size={16} />
          {t('active', { card: t(card) })}
        </span>
      ))}
      {cards.map((card, i) => (
        <button
          key={`${card}-${i}`}
          type="button"
          className="card-chip"
          data-card={card}
          disabled={!playable(view, card)}
          title={t(cardInfoKey(card))}
          onClick={() => act({ t: 'card', card })}
        >
          <CardIcon card={card} size={18} />
          <span>{t(card)}</span>
        </button>
      ))}
    </>
  )
}

export function DrawChoice({ cards, act }: { cards: CardType[]; act: (a: Action) => void }) {
  return (
    <div className="draw-choice">
      {cards.map((card, index) => (
        <button key={card} type="button" className="draw-card" data-card={card} onClick={() => act({ t: 'pickCard', index })}>
          <CardIcon card={card} size={30} />
          <strong>{t(card)}</strong>
          <small>{t(cardInfoKey(card))}</small>
        </button>
      ))}
    </div>
  )
}
