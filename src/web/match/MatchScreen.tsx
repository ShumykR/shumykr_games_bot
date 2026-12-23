import { useEffect, useMemo, useRef, useState } from 'react'
import type { Action, GameEvent, GameView, MapDef, PlayerId } from '../../engine/types'
import { getMap } from '../../maps'
import { t } from '../i18n'
import { Result } from '../screens/Result'
import type { MatchSession, SessionUpdate } from '../session/types'
import { EmotePicker } from './Emotes'
import { Menu } from './Menu'
import { ActionBar } from './ActionBar'
import { DiceOverlay, type AttackEvent } from './DiceOverlay'
import { Hud } from './Hud'
import { MapView } from './MapView'
import { destinationsOf, targetsOf, useMatchUi } from './useMatchUi'

interface Roll {
  event: AttackEvent
  defender: PlayerId | null
}

interface Snapshot {
  update: SessionUpdate
  lastEvent: GameEvent | null
  roll: Roll | null
  emote: SessionUpdate['emote'] | null
  /** Counts rematches, so that nothing on screen carries over into the next match. */
  match: number
}

const EMOTE_MS = 2200

interface ScreenProps {
  session: MatchSession
  mode: 'online' | 'bot'
  onExit: () => void
}

/** Follows the session, keeping the latest event and the dice still to be shown. */
function useSession(session: MatchSession) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const previous = useRef<GameView | null>(null)
  useEffect(
    () =>
      session.subscribe((update) => {
        const before = previous.current
        previous.current = update.room.view
        const newest = [...update.events].reverse()
        const attack = newest.find((e) => e.t === 'attack')
        const action = newest.find((e) => e.t === 'attack' || e.t === 'maneuver' || e.t === 'reinforce')
        const restarted = before?.phase === 'over' && update.room.view?.phase !== 'over'
        setSnapshot((old) => {
          const kept = restarted ? null : old
          return {
            update,
            lastEvent: action ?? kept?.lastEvent ?? null,
            roll: attack ? { event: attack, defender: before?.cells[attack.to].owner ?? null } : (kept?.roll ?? null),
            match: (old?.match ?? 0) + (restarted ? 1 : 0),
            emote: update.emote ?? kept?.emote ?? null,
          }
        })
      }),
    [session],
  )
  const dismissRoll = () => setSnapshot((old) => old && { ...old, roll: null })
  const emoteId = snapshot?.emote?.id
  useEffect(() => {
    if (emoteId === undefined) return
    const id = setTimeout(() => setSnapshot((old) => old && { ...old, emote: null }), EMOTE_MS)
    return () => clearTimeout(id)
  }, [emoteId])
  return { snapshot, dismissRoll }
}

export function MatchScreen({ session, mode, onExit }: ScreenProps) {
  const { snapshot, dismissRoll } = useSession(session)
  const view = snapshot?.update.room.view
  if (!snapshot || !view) return null
  const map = getMap(snapshot.update.room.mapId)
  return <Match session={session} mode={mode} onExit={onExit} snapshot={snapshot} view={view} map={map} dismissRoll={dismissRoll} />
}

interface MatchProps extends ScreenProps {
  snapshot: Snapshot
  view: GameView
  map: MapDef
  dismissRoll: () => void
}

function Match({ session, mode, onExit, snapshot, view, map, dismissRoll }: MatchProps) {
  const { update, lastEvent, roll, emote } = snapshot
  const online = mode === 'online'
  const connected = update.connection === 'ok'
  const match = useMatchUi(map, view)
  const targets = useMemo(() => targetsOf(match.ui, map, view), [match.ui, map, view])
  const act = (a: Action) => session.act(a)
  const rematch = () => session.rematch()

  return (
    <main className="match">
      <Hud map={map} room={update.room} view={view} clockOffset={update.clockOffset} emote={emote} />
      <div className="board">
        <MapView
          key={`${map.id}-${snapshot.match}`}
          map={map}
          view={view}
          source={match.ui.source}
          dest={match.ui.dest}
          targets={targets}
          destinations={destinationsOf(match.ui, map, view)}
          placements={match.ui.placements}
          focus={match.ui.focus}
          lastEvent={lastEvent}
          onTap={(id) => {
            const action = match.tap(id)
            if (action) act(action)
          }}
        />
        {!connected && (
          <div className="banner" role="status">
            {t(update.connection === 'closed' ? 'closed' : 'reconnecting')}
          </div>
        )}
        {connected && update.error && <div className="toast">{t('illegal')}</div>}
        <Menu online={online} over={view.phase === 'over'} resign={() => act({ t: 'resign' })} leave={onExit} />
        {online && <EmotePicker send={(e) => session.emote(e)} />}
        {roll && <DiceOverlay map={map} view={view} event={roll.event} defender={roll.defender} onDone={dismissRoll} />}
      </div>
      <ActionBar map={map} view={view} match={match} lastEvent={lastEvent} act={act} rematch={rematch} locked={!connected} />
      {view.phase === 'over' && !roll && (
        <Result room={update.room} view={view} tallies={update.tallies} partial={update.partial} online={online} rematch={rematch} onExit={onExit} />
      )}
    </main>
  )
}
