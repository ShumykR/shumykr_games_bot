import type { Action, GameEvent, GameView, MapDef } from '../../engine/types'
import { t, tx } from '../i18n'
import { CardRow, DrawChoice, playable } from './CardRow'
import { ReinforceControls, Stepper } from './ReinforceControls'
import { canAttackFrom, canFinish, maxMove, remaining, type useMatchUi } from './useMatchUi'

interface Props {
  map: MapDef
  view: GameView
  match: ReturnType<typeof useMatchUi>
  lastEvent: GameEvent | null
  act: (a: Action) => void
  rematch: () => void
  /** No connection: nothing can be sent. */
  locked: boolean
}

export function ActionBar({ map, view, match, lastEvent, act, rematch, locked }: Props) {
  const { ui, step, place, auto } = match
  const name = (id: string) => tx(map.territories.find((x) => x.id === id)!.name)
  const mine = view.current === view.you && view.phase !== 'over'
  const left = remaining(ui, view)
  const drawing = mine && view.phase === 'draw' && view.drawChoice

  const hint = () => {
    if (view.phase === 'over') return t('hintOver')
    if (!mine) {
      const e = lastEvent && 'player' in lastEvent && lastEvent.player !== view.you ? lastEvent : null
      if (e?.t === 'attack') return t(e.success ? 'oppAttackWon' : 'oppAttackLost', { to: name(e.to) })
      if (e?.t === 'maneuver') return t('oppManeuver', { from: name(e.from), to: name(e.to) })
      if (e?.t === 'reinforce') return t('oppReinforce')
      return t('hintOpponent')
    }
    switch (view.phase) {
      case 'attack':
        if (ui.source) return t('hintPickTarget', { from: name(ui.source) })
        return t(Object.keys(view.cells).some((id) => canAttackFrom(map, view, id)) ? 'hintPickSource' : 'hintNoAttack')
      case 'maneuver':
        if (ui.source && ui.dest) return t('hintManeuverCount', { from: name(ui.source), to: name(ui.dest) })
        if (ui.source) return t('hintManeuverDest', { from: name(ui.source) })
        return t('hintManeuver')
      case 'reinforce':
        if (left <= 0) return t('hintReinforceDone')
        return canFinish(ui, map, view) ? t('hintReinforceFull') : t('hintReinforce', { n: left })
      default:
        return t('hintDraw')
    }
  }

  const tools = () => {
    if (mine && view.phase === 'maneuver' && ui.source && ui.dest) {
      const max = maxMove(map, view, ui.source, ui.dest)
      return <Stepper value={String(ui.count)} label={name(ui.dest)} onStep={step} canLess={ui.count > 1} canMore={ui.count < max} />
    }
    if (mine && view.phase === 'reinforce') {
      return (
        <>
          <ReinforceControls map={map} focus={ui.focus} added={ui.focus ? (ui.placements[ui.focus] ?? 0) : 0} left={left} done={canFinish(ui, map, view)} onStep={(d) => ui.focus && place(ui.focus, d)} onAuto={auto} />
          <CardRow view={view} cards={view.hand.filter((c) => playable(view, c))} act={act} />
        </>
      )
    }
    if (!view.hand.length && !(mine && (view.assault || view.retreat || view.mobilize))) return <span className="no-cards">{t('noCards')}</span>
    return <CardRow view={view} cards={view.hand} act={act} />
  }

  const primary = () => {
    if (view.phase === 'over') return { label: t('playAgain'), run: rematch }
    if (!mine) return { label: t('opponentTurn'), run: null }
    switch (view.phase) {
      case 'attack':
        return { label: t('toManeuver'), run: () => act({ t: 'endAttack' }) }
      case 'maneuver': {
        const { source, dest, count } = ui
        if (source && dest) return { label: t('move', { n: count }), run: () => act({ t: 'maneuver', from: source, to: dest, count }) }
        return { label: t('skipManeuver'), run: () => act({ t: 'skipManeuver' }) }
      }
      default:
        return { label: t('endTurn'), run: canFinish(ui, map, view) ? () => act({ t: 'reinforce', placements: ui.placements }) : null }
    }
  }

  const button = drawing ? null : primary()
  return (
    <footer className="action-bar">
      <p className="hint" aria-live="polite">
        {hint()}
      </p>
      {drawing ? (
        <DrawChoice cards={drawing} act={act} />
      ) : (
        <>
          <div className="tools">{tools()}</div>
          <button type="button" className={`primary${mine || view.phase === 'over' ? '' : ' waiting'}`} disabled={!button!.run || locked} onClick={() => button!.run?.()}>
            {button!.label}
          </button>
        </>
      )}
    </footer>
  )
}
