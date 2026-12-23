import type { Action, GameEvent, GameView, MapDef } from '../../engine/types'
import { t, tx } from '../i18n'
import { CardIcon } from '../icons'
import { CardHand } from './CardHand'
import { ReinforceControls, Stepper } from './ReinforceControls'
import { canAttackFrom, canFinish, maxMove, remaining, type useMatchUi } from './useMatchUi'

interface Props {
  map: MapDef
  view: GameView
  match: ReturnType<typeof useMatchUi>
  lastEvent: GameEvent | null
  /** The card picked in the draw choice, waiting to be confirmed. */
  picked: number | null
  openCard: (index: number) => void
  act: (a: Action) => void
  rematch: () => void
  /** No connection: nothing can be sent. */
  locked: boolean
  /** False just after the phase has changed: taps on the main button are ignored. */
  settled: boolean
}

export function ActionBar({ map, view, match, lastEvent, picked, openCard, act, rematch, locked, settled }: Props) {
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
      if (e?.t === 'card') return t('oppCard', { card: t(e.card) })
      return t('hintOpponent')
    }
    if (ui.card) return t('cardSpentLater')
    switch (view.phase) {
      case 'attack':
        if (ui.source) return t('hintPickTarget', { from: name(ui.source) })
        return t(Object.keys(view.cells).some((id) => canAttackFrom(map, view, id)) ? 'hintPickSource' : 'hintNoAttack', { n: view.attacksLeft })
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
    const hand = (folded: boolean) => <CardHand map={map} view={view} folded={folded} onOpen={openCard} />
    if (mine && view.phase === 'maneuver' && ui.source && ui.dest && !ui.card) {
      const max = maxMove(map, view, ui.source, ui.dest)
      return (
        <>
          <Stepper value={String(ui.count)} label={name(ui.dest)} onStep={step} canLess={ui.count > 1} canMore={ui.count < max} />
          {hand(true)}
        </>
      )
    }
    if (mine && view.phase === 'reinforce') {
      return (
        <>
          <ReinforceControls map={map} focus={ui.focus} added={ui.focus ? (ui.placements[ui.focus] ?? 0) : 0} left={left} done={canFinish(ui, map, view)} onStep={(d) => ui.focus && place(ui.focus, d)} onAuto={auto} />
          {hand(true)}
        </>
      )
    }
    if (drawing) return null
    return view.hand.length ? hand(false) : <span className="no-cards">{t('noCards')}</span>
  }

  // Effects already bought for this turn.
  const active = mine ? (['assault', 'retreat'] as const).filter((card) => view[card]) : []

  const primary = () => {
    if (view.phase === 'over') return { label: t('playAgain'), run: rematch }
    if (!mine) return { label: t('opponentTurn'), run: null }
    if (drawing) {
      if (picked === null) return { label: t('drawPick'), run: null }
      return { label: t('drawTake', { card: t(drawing[picked]) }), run: () => act({ t: 'pickCard', index: picked }) }
    }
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

  const button = primary()
  return (
    <footer className="action-bar">
      <div className="hint" aria-live="polite">
        {active.map((card) => (
          <span key={card} className="card-active" data-active={card} title={t('active', { card: t(card) })}>
            <CardIcon card={card} size={14} />
            {t(card)}
          </span>
        ))}
        <p>{hint()}</p>
      </div>
      <div className="tools">{tools()}</div>
      <button type="button" className={`primary${mine || view.phase === 'over' ? '' : ' waiting'}`} disabled={!button.run || locked} onClick={() => settled && button.run?.()}>
        {button.label}
      </button>
    </footer>
  )
}
