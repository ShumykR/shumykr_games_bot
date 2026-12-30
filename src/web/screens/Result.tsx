import { CONFIG } from '../../engine/config'
import type { GameView, PlayerId } from '../../engine/types'
import type { RoomSnapshot } from '../../shared/protocol'
import { Avatar } from '../avatars'
import { t } from '../i18n'
import type { Tally } from '../session/tally'

function reason(view: GameView, won: boolean): string {
  switch (view.endReason) {
    case 'elimination':
      return t('reasonElimination')
    case 'rounds':
      return t('reasonRounds', { n: CONFIG.maxRounds })
    case 'resign':
      return t(won ? 'reasonResign' : 'youResigned')
    case 'timeout':
      return t(won ? 'reasonTimeout' : 'youTimedOut')
    default:
      return ''
  }
}

interface Props {
  room: RoomSnapshot
  view: GameView
  tallies: [Tally, Tally]
  partial: boolean
  online: boolean
  rematch: () => void
  onExit: () => void
}

export function Result({ room, view, tallies, partial, online, rematch, onExit }: Props) {
  const outcome = view.winner === 'draw' ? 'draw' : view.winner === view.you ? 'victory' : 'defeat'
  const opponent = (1 - view.you) as PlayerId
  const asked = room.rematch[view.you]
  const invited = room.rematch[opponent]
  const gone = online && !room.players[opponent]?.online
  const cells = Object.values(view.cells)
  const rows: [string, (seat: PlayerId) => string | number][] = [
    [t('territories'), (seat) => cells.filter((c) => c.owner === seat).length],
    [t('units'), (seat) => cells.reduce((n, c) => n + (c.owner === seat ? c.units : 0), 0)],
    [t('attacks'), (seat) => `${tallies[seat].won}/${tallies[seat].total}`],
  ]
  // The player's own column comes first.
  const seats: PlayerId[] = [view.you, opponent]
  return (
    <div className="overlay result-overlay" role="dialog" aria-modal="true" aria-labelledby="result-title">
      <div className={`panel ${outcome}`}>
        <h1 id="result-title">{t(outcome)}</h1>
        <p>{reason(view, outcome === 'victory')}</p>
        <table className="scores">
          <thead>
            <tr>
              <td />
              {seats.map((seat) => (
                <th key={seat} className={`p${seat}${view.winner === seat ? ' winner' : ''}`} scope="col">
                  <Avatar index={room.players[seat]?.avatar ?? 0} photo={room.players[seat]?.photo} size={48} />
                  <span className="nick">
                    <span className="marker" />
                    <span>{room.players[seat]?.nick}</span>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, value]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                {seats.map((seat) => (
                  <td key={seat} className={`p${seat}`}>
                    {value(seat)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {partial && <p className="partial">{t('partialStats')}</p>}
        <p className="rematch-state" aria-live="polite">
          {gone ? t('opponentGone') : invited && !asked ? t('rematchAsked') : ''}
        </p>
        <button type="button" className="primary" disabled={asked} onClick={rematch}>
          {t(!online ? 'playAgain' : asked ? 'rematchSent' : invited ? 'acceptRematch' : 'rematch')}
        </button>
        <button type="button" className="secondary" onClick={onExit}>
          {t('home')}
        </button>
      </div>
    </div>
  )
}
