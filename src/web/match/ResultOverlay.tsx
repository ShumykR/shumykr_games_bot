import { CONFIG } from '../../engine/config'
import type { GameView } from '../../engine/types'
import type { PlayerInfo } from '../../shared/protocol'
import { Avatar } from '../avatars'
import { t, type TextKey } from '../i18n'
import { FlagIcon } from '../icons'

const REASONS: Record<NonNullable<GameView['endReason']>, TextKey> = {
  elimination: 'reasonElimination',
  rounds: 'reasonRounds',
  resign: 'reasonResign',
  timeout: 'reasonTimeout',
}

export function ResultOverlay({ view, players, rematch }: { view: GameView; players: (PlayerInfo | null)[]; rematch: () => void }) {
  const outcome = view.winner === 'draw' ? 'draw' : view.winner === view.you ? 'victory' : 'defeat'
  return (
    <div className="overlay result-overlay" role="dialog" aria-modal="true" aria-labelledby="result-title">
      <div className={`panel ${outcome}`}>
        <h1 id="result-title">{t(outcome)}</h1>
        {view.endReason && <p>{t(REASONS[view.endReason], { n: CONFIG.maxRounds })}</p>}
        <div className="scores">
          {([0, 1] as const).map((seat) => (
            <div key={seat} className={`score p${seat}${view.winner === seat ? ' winner' : ''}`}>
              <Avatar index={players[seat]?.avatar ?? 0} size={52} />
              <span className="nick">
                <span className="marker" />
                {players[seat]?.nick}
              </span>
              <strong>
                <FlagIcon size={18} />
                {Object.values(view.cells).filter((c) => c.owner === seat).length}
              </strong>
            </div>
          ))}
        </div>
        <button type="button" className="primary" onClick={rematch}>
          {t('playAgain')}
        </button>
      </div>
    </div>
  )
}
