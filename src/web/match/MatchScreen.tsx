import { useEffect, useMemo, useState } from 'react'
import type { Action, GameView, MapDef } from '../../engine/types'
import { getMap } from '../../maps'
import { t, tx } from '../i18n'
import { CloseIcon, RegionsIcon } from '../icons'
import { Result } from '../screens/Result'
import type { MatchSession } from '../session/types'
import { guardClosing } from '../telegram'
import { ActionBar } from './ActionBar'
import { CardDetail } from './CardHand'
import { pickableFor } from './cards'
import { DiceOverlay } from './DiceOverlay'
import { DrawChoice } from './DrawChoice'
import { EmotePicker } from './Emotes'
import { Hud } from './Hud'
import { MapView } from './MapView'
import { Menu } from './Menu'
import type { Frame } from './playback'
import { RegionPanel } from './RegionPanel'
import { Tutorial } from './Tutorial'
import { destinationsOf, targetsOf, useMatchUi } from './useMatchUi'
import { useSession, type Snapshot } from './useSession'

const SETTLE_MS = 500

interface ScreenProps {
  session: MatchSession
  mode: 'online' | 'bot'
  onExit: () => void
}

export function MatchScreen({ session, mode, onExit }: ScreenProps) {
  const { snapshot, frame, skip } = useSession(session)
  const view = snapshot?.update.room.view
  if (!snapshot || !view || !frame) return null
  const map = getMap(snapshot.update.room.mapId)
  return <Match key={snapshot.match} session={session} mode={mode} onExit={onExit} snapshot={snapshot} view={view} frame={frame} skip={skip} map={map} />
}

interface MatchProps extends ScreenProps {
  snapshot: Snapshot
  view: GameView
  frame: Frame
  skip: () => void
  map: MapDef
}

function Match({ session, mode, onExit, snapshot, view, frame, skip, map }: MatchProps) {
  const { update, lastEvent, emote } = snapshot
  const shown = frame.view
  const fx = frame.fx
  const online = mode === 'online'
  const connected = update.connection === 'ok'
  const match = useMatchUi(map, view)
  const { ui } = match
  const targets = useMemo(() => targetsOf(ui, map, view), [ui, map, view])
  const pickable = useMemo(() => (ui.card ? pickableFor(map, view, ui.card) : []), [ui.card, map, view])
  const [openCard, setOpenCard] = useState<number | null>(null)
  const [regions, setRegions] = useState<{ selected: string | null } | null>(null)
  const [picked, setPicked] = useState<number | null>(null)
  const act = (a: Action) => session.act(a)
  const rematch = () => session.rematch()

  // The main button means something else in the next phase: the end of a double tap must not press it.
  const step = `${view.round}/${view.current}/${view.phase}`
  const [settled, setSettled] = useState(step)
  useEffect(() => {
    const id = setTimeout(() => setSettled(step), SETTLE_MS)
    return () => clearTimeout(id)
  }, [step])

  const over = view.phase === 'over'
  useEffect(() => {
    guardClosing(!over)
    return () => guardClosing(false)
  }, [over])

  const drawing = view.current === view.you && view.phase === 'draw' ? view.drawChoice : null

  // Nothing opened in one turn or phase stays open into the next.
  useEffect(() => {
    setOpenCard(null)
    setPicked(null)
  }, [view.round, view.current, view.phase])

  const aim = ui.card && (ui.card === 'fortify' ? 'aimFortify' : ui.card === 'sabotage' ? 'aimSabotage' : ui.source ? 'aimAirborneTo' : 'aimAirborneFrom')
  const capital = fx?.kind === 'capture' && fx.capital ? fx : null

  return (
    <main className="match">
      <Hud map={map} room={update.room} view={shown} clockOffset={update.clockOffset} emote={emote} />
      <div className="board">
        <MapView
          map={map}
          view={shown}
          fx={fx}
          source={ui.source}
          dest={ui.dest}
          targets={targets}
          destinations={destinationsOf(ui, map, view)}
          pickable={ui.card && !ui.source ? pickable : []}
          aiming={ui.card !== null}
          placements={ui.placements}
          focus={ui.focus}
          region={regions?.selected ?? null}
          onTap={(id) => {
            if (regions) setRegions(null)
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
        {aim && (
          <div className="aim-banner" role="status">
            <p>{t(aim)}</p>
            <button type="button" aria-label={t('cardCancel')} onClick={match.cancelCard}>
              <CloseIcon />
            </button>
          </div>
        )}
        {capital && (
          <div key={capital.id} className={`capital-banner${capital.player === view.you ? '' : ' lost'}`} role="status">
            <strong>{t(capital.player === view.you ? 'capitalTaken' : 'capitalLost')}</strong>
            <span>{tx(map.territories.find((x) => x.id === capital.to)!.name)}</span>
          </div>
        )}
        <Menu online={online} over={view.phase === 'over'} resign={() => act({ t: 'resign' })} leave={onExit} />
        {!aim && (
          <button type="button" className="round-button regions-button" aria-label={t('regions')} aria-pressed={!!regions} onClick={() => setRegions(regions ? null : { selected: null })}>
            <RegionsIcon />
          </button>
        )}
        {online && <EmotePicker send={(e) => session.emote(e)} />}
        <Tutorial view={view} ui={ui} hidden={!frame.idle || openCard !== null || !!regions} />
        {regions && (
          <RegionPanel map={map} view={shown} selected={regions.selected} onSelect={(selected) => setRegions({ selected })} onClose={() => setRegions(null)} />
        )}
        {openCard !== null && (
          <CardDetail map={map} view={view} index={openCard} locked={!connected} onSelect={setOpenCard} onClose={() => setOpenCard(null)} act={act} aim={match.aim} />
        )}
        {drawing && frame.idle && <DrawChoice view={view} cards={drawing} picked={picked} onPick={setPicked} />}
        {fx?.kind === 'dice' && <DiceOverlay key={fx.id} map={map} view={view} event={fx.event} defender={fx.defender} onDone={skip} />}
      </div>
      <ActionBar
        map={map}
        view={view}
        match={match}
        lastEvent={lastEvent}
        picked={picked}
        openCard={(i) => {
          setRegions(null)
          setOpenCard(i)
        }}
        act={act}
        rematch={rematch}
        locked={!connected || (view.phase === 'maneuver' && !frame.idle)}
        settled={settled === step}
      />
      {view.phase === 'over' && frame.idle && (
        <Result room={update.room} view={view} tallies={update.tallies} partial={update.partial} online={online} rematch={rematch} onExit={onExit} />
      )}
    </main>
  )
}
