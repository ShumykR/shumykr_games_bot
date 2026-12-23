import { useEffect } from 'react'
import type { GameEvent, GameView, MapDef, PlayerId } from '../../engine/types'
import { t, tx } from '../i18n'

export type AttackEvent = Extract<GameEvent, { t: 'attack' }>

const SHOW_MS = 900

const PIPS: Record<number, [number, number][]> = {
  1: [[12, 12]],
  2: [[7, 7], [17, 17]],
  3: [[7, 7], [12, 12], [17, 17]],
  4: [[7, 7], [17, 7], [7, 17], [17, 17]],
  5: [[7, 7], [17, 7], [12, 12], [7, 17], [17, 17]],
  6: [[7, 6], [17, 6], [7, 12], [17, 12], [7, 18], [17, 18]],
}

function Die({ face, delay }: { face: number; delay: number }) {
  return (
    <svg className="die" viewBox="0 0 24 24" style={{ animationDelay: `${delay}ms` }} data-face={face}>
      <rect x="1" y="1" width="22" height="22" rx="5.500" />
      {PIPS[face].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="2.300" />
      ))}
    </svg>
  )
}

function Side({ dice, player, name, winner }: { dice: number[]; player: PlayerId | null; name: string; winner: boolean }) {
  return (
    <div className={`dice-side o${player ?? 'n'}${winner ? ' winner' : ''}`}>
      <div className="dice-name">
        <span className="marker" />
        {name}
      </div>
      <div className="dice-line">
        <div className="dice">
          {dice.map((face, i) => (
            <Die key={i} face={face} delay={i * 40} />
          ))}
        </div>
        <strong className="dice-sum">{dice.reduce((a, b) => a + b, 0)}</strong>
      </div>
    </div>
  )
}

interface Props {
  map: MapDef
  event: AttackEvent
  view: GameView
  /** Who held the target before the attack. */
  defender: PlayerId | null
  onDone: () => void
}

export function DiceOverlay({ map, event, view, defender, onDone }: Props) {
  useEffect(() => {
    const id = setTimeout(onDone, SHOW_MS)
    return () => clearTimeout(id)
  }, [event])

  const name = (id: string) => tx(map.territories.find((x) => x.id === id)!.name)
  const good = event.success === (event.player === view.you)
  return (
    <div className="overlay dice-overlay" onPointerUp={onDone} role="status">
      <div className="panel">
        <Side dice={event.attack} player={event.player} name={name(event.from)} winner={event.success} />
        <div className={`verdict ${good ? 'good' : 'bad'}`}>{t(event.success ? 'attackWon' : 'attackLost')}</div>
        <Side dice={event.defense} player={defender} name={name(event.to)} winner={!event.success} />
      </div>
    </div>
  )
}
