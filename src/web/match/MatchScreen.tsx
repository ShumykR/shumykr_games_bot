import { useEffect, useMemo, useRef, useState } from 'react'
import type { Action, GameEvent, GameView, MapDef, PlayerId } from '../../engine/types'
import { getMap } from '../../maps'
import { t } from '../i18n'
import type { MatchSession, SessionUpdate } from '../session/types'
import { ActionBar } from './ActionBar'
import { DiceOverlay, type AttackEvent } from './DiceOverlay'
import { Hud } from './Hud'
import { MapView } from './MapView'
import { ResultOverlay } from './ResultOverlay'
import { destinationsOf, targetsOf, useMatchUi } from './useMatchUi'

interface Roll {
  event: AttackEvent
  defender: PlayerId | null
}

interface Snapshot {
  update: SessionUpdate
  lastEvent: GameEvent | null
  roll: Roll | null
  /** Counts rematches, so that nothing on screen carries over into the next match. */
  match: number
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
          }
        })
      }),
    [session],
  )
  const dismissRoll = () => setSnapshot((old) => old && { ...old, roll: null })
  return { snapshot, dismissRoll }
}

export function MatchScreen({ session }: { session: MatchSession }) {
  const { snapshot, dismissRoll } = useSession(session)
  const view = snapshot?.update.room.view
  if (!snapshot || !view) return null
  return <Match session={session} snapshot={snapshot} view={view} map={getMap(snapshot.update.room.mapId)} dismissRoll={dismissRoll} />
}

interface MatchProps {
  session: MatchSession
  snapshot: Snapshot
  view: GameView
  map: MapDef
  dismissRoll: () => void
}

function Match({ session, snapshot, view, map, dismissRoll }: MatchProps) {
  const { update, lastEvent, roll } = snapshot
  const match = useMatchUi(map, view)
  const targets = useMemo(() => targetsOf(match.ui, map, view), [match.ui, map, view])
  const act = (a: Action) => session.act(a)
  const rematch = () => session.rematch()
  const problem = update.connection !== 'ok' ? t(update.connection) : update.error ? t('illegal') : null

  return (
    <main className="match">
      <Hud map={map} room={update.room} view={view} />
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
        {problem && <div className="toast">{problem}</div>}
        {roll && <DiceOverlay map={map} view={view} event={roll.event} defender={roll.defender} onDone={dismissRoll} />}
      </div>
      <ActionBar map={map} view={view} match={match} lastEvent={lastEvent} act={act} rematch={rematch} />
      {view.phase === 'over' && !roll && <ResultOverlay view={view} players={update.room.players} rematch={rematch} />}
    </main>
  )
}
