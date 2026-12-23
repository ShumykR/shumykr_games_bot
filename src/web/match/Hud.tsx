import { useEffect, useState } from 'react'
import { incomeFor } from '../../engine'
import { CONFIG } from '../../engine/config'
import type { GameView, MapDef, Phase, PlayerId } from '../../engine/types'
import type { PlayerInfo, RoomSnapshot } from '../../shared/protocol'
import type { SessionUpdate } from '../session/types'
import { EmoteArt } from './Emotes'
import { Avatar } from '../avatars'
import { phaseKey, t } from '../i18n'
import { FlagIcon, TroopIcon } from '../icons'

interface CardProps {
  map: MapDef
  view: GameView
  seat: PlayerId
  player: PlayerInfo
  emote: SessionUpdate['emote'] | null
}

function PlayerCard({ map, view, seat, player, emote }: CardProps) {
  const active = view.current === seat && view.phase !== 'over'
  const territories = Object.values(view.cells).filter((c) => c.owner === seat).length
  return (
    <div className={`player p${seat}${active ? ' active' : ''}${seat === view.you ? ' me' : ''}`} data-testid={`player-${seat}`}>
      <Avatar index={player.avatar} size={40} />
      <div className="player-text">
        <div className="nick">
          <span className="marker" />
          <span className="nick-text">{player.nick}</span>
        </div>
        <div className="stats">
          <span title={t('territories')}>
            <FlagIcon size={13} />
            {territories}
          </span>
          <span title={t('income')}>
            <TroopIcon size={13} />+{incomeFor(map, view, seat)}
          </span>
        </div>
      </div>
      {active && <span className="turn-badge">{t('turnBadge')}</span>}
      {!player.online && <span className="offline-badge">{t('offline')}</span>}
      {emote?.from === seat && (
        <span key={emote.id} className="emote-bubble" data-emote={emote.emote}>
          <EmoteArt emote={emote.emote} size={44} />
        </span>
      )}
    </div>
  )
}

/** Seconds left, counted on the server's clock. */
function Timer({ deadline, offset }: { deadline: number; offset: number }) {
  const [, tick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 500)
    return () => clearInterval(id)
  }, [])
  const left = Math.max(0, Math.ceil((deadline - Date.now() - offset) / 1000))
  return (
    <div className={`timer${left <= 15 ? ' urgent' : ''}`}>
      {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
    </div>
  )
}

const STEPS: Exclude<Phase, 'over' | 'draw'>[] = ['attack', 'maneuver', 'reinforce']

interface Props {
  map: MapDef
  room: RoomSnapshot
  view: GameView
  clockOffset: number
  emote: SessionUpdate['emote'] | null
}

export function Hud({ map, room, view, clockOffset, emote }: Props) {
  const steps: Exclude<Phase, 'over'>[] = view.phase === 'draw' ? [...STEPS, 'draw'] : STEPS
  return (
    <header className="hud">
      <div className="hud-row">
        {room.players[0] && <PlayerCard map={map} view={view} seat={0} player={room.players[0]} emote={emote} />}
        <div className="round">
          <span>{t('round')}</span>
          <strong>
            {view.round}/{CONFIG.maxRounds}
          </strong>
          {room.deadline !== null && view.phase !== 'over' && <Timer deadline={room.deadline} offset={clockOffset} />}
        </div>
        {room.players[1] && <PlayerCard map={map} view={view} seat={1} player={room.players[1]} emote={emote} />}
      </div>
      <ol className={`phases turn-${view.current}`}>
        {steps.map((phase) => (
          <li key={phase} aria-current={view.phase === phase ? 'step' : undefined}>
            {t(phaseKey[phase])}
          </li>
        ))}
      </ol>
    </header>
  )
}
