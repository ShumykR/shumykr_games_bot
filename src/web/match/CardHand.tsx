/** The player's cards: small ones under the thumb, and a large one to read before playing it. */
import type { Action, CardType, GameView, MapDef } from '../../engine/types'
import { cardInfoKey, t, type TextKey } from '../i18n'
import { CardIcon, CardsIcon } from '../icons'
import { cardStatus, isTargeted, type CardBlock } from './cards'

const whyKey = (block: CardBlock): TextKey => `why${block[0].toUpperCase()}${block.slice(1)}` as TextKey

export function CardFace({ card, large }: { card: CardType; large?: boolean }) {
  return (
    <span className={`face face-${card}${large ? ' large' : ''}`}>
      <span className="face-art">
        <CardIcon card={card} size={large ? 72 : 24} />
      </span>
      <strong>{t(card)}</strong>
      {large && <small>{t(cardInfoKey(card))}</small>}
    </span>
  )
}

interface HandProps {
  map: MapDef
  view: GameView
  /** The tools row is taken by a stepper: the hand is a single button. */
  folded: boolean
  onOpen: (index: number) => void
}

export function CardHand({ map, view, folded, onOpen }: HandProps) {
  if (!view.hand.length) return null
  if (folded) {
    return (
      <button type="button" className="hand-button" aria-label={t('yourCards')} onClick={() => onOpen(0)}>
        <CardsIcon />
        <span>{view.hand.length}</span>
      </button>
    )
  }
  return (
    <div className="hand">
      {view.hand.map((card, i) => (
        <button
          key={`${card}-${i}`}
          type="button"
          className={`card-chip${cardStatus(map, view, card) ? ' unusable' : ''}`}
          data-card={card}
          onClick={() => onOpen(i)}
        >
          <CardFace card={card} />
        </button>
      ))}
    </div>
  )
}

interface DetailProps {
  map: MapDef
  view: GameView
  index: number
  locked: boolean
  onSelect: (index: number) => void
  onClose: () => void
  act: (a: Action) => void
  aim: (card: CardType) => void
}

/** Over the map only, so the action bar stays where it is. */
export function CardDetail({ map, view, index, locked, onSelect, onClose, act, aim }: DetailProps) {
  const card = view.hand[index]
  if (!card) return null
  const block = cardStatus(map, view, card)
  const play = () => {
    if (isTargeted(card)) aim(card)
    else act({ t: 'card', card })
    onClose()
  }
  return (
    <div className="overlay card-overlay" role="dialog" aria-label={t(card)} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="card-detail">
        {view.hand.length > 1 && (
          <div className="card-tabs">
            {view.hand.map((other, i) => (
              <button key={`${other}-${i}`} type="button" aria-pressed={i === index} aria-label={t(other)} className={`face-${other}`} onClick={() => onSelect(i)}>
                <CardIcon card={other} size={22} />
              </button>
            ))}
          </div>
        )}
        <CardFace card={card} large />
        {block && <p className="card-why">{t(whyKey(block))}</p>}
        <div className="card-buttons">
          <button type="button" className="secondary" onClick={onClose}>
            {t('close')}
          </button>
          <button type="button" className="primary card-play" disabled={!!block || locked} onClick={play}>
            {t('play')}
          </button>
        </div>
      </div>
    </div>
  )
}
