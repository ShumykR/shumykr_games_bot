/** After the match: both routes on one chart, turn by turn. */
import { useEffect, useState } from 'react'
import { col, row } from '../../sub/sea'
import type { SubView } from '../../sub/types'
import { BLUE, BoatMark, Chart, pointOf, RED, Track } from './Chart'
import { T } from './text'

export function Debrief({ view, onAgain, onLeave }: { view: SubView; onAgain: () => void; onLeave: () => void }) {
  const { side, turn } = view
  const { logs, shots } = view.reveal!
  const [upTo, setUpTo] = useState(0)
  const [running, setRunning] = useState(true)
  useEffect(() => {
    if (!running || upTo >= turn) return
    const timer = setTimeout(() => setUpTo(upTo + 1), Math.max(110, 3500 / turn))
    return () => clearTimeout(timer)
  }, [upTo, running, turn])
  const { winner } = view.over!
  const mine = shots.filter((s) => s.by === side)
  const hits = mine.filter((s) => s.damage[1 - side] > 0).length
  const missed = mine.filter((s) => !s.damage[1 - side]).map((s) => s.miss)
  const route = (who: number) => logs[who].filter((l) => l.turn <= upTo).map((l) => pointOf(l.cell))
  return (
    <main className="sub sub-match sub-debrief" data-testid="sub-debrief">
      <header>
        <h1>{winner === null ? T.draw : winner === side ? T.won : T.lost}</h1>
      </header>
      <Chart>
        {[1 - side, side].map((who) => {
          const cells = route(who)
          return <Track key={who} points={cells} color={who === side ? BLUE : RED} />
        })}
        {[1 - side, side].map((who) => {
          const cells = route(who)
          return <BoatMark key={who} at={cells[cells.length - 1]} from={cells[cells.length - 2]} color={who === side ? BLUE : RED} foe={who !== side} />
        })}
        {shots
          .filter((s) => s.turn === upTo)
          .map((s) => (
            <circle key={s.by} className="sub-mark" cx={col(s.cell) * 30 + 15} cy={row(s.cell) * 30 + 15} r="20" />
          ))}
      </Chart>
      <p className="sub-say">{T.debrief}</p>
      <section className="sub-panel">
        <label>
          {T.replay}: {upTo}
          <input type="range" min="0" max={turn} value={upTo} onChange={(e) => (setRunning(false), setUpTo(Number(e.target.value)))} />
        </label>
        <dl>
          <dt>{T.statTurns}</dt>
          <dd>{turn}</dd>
          <dt>
            {T.statShots}, {T.statHits}
          </dt>
          <dd>
            {mine.length}, {hits}
          </dd>
          {missed.length > 0 && (
            <>
              <dt>{T.statMiss}</dt>
              <dd>{T.cells(Math.min(...missed))}</dd>
            </>
          )}
        </dl>
      </section>
      <footer>
        <button type="button" className="sub-tab" onClick={onLeave}>
          {T.leave}
        </button>
        <button type="button" className="sub-ready" data-testid="sub-again" onClick={onAgain}>
          {T.again}
        </button>
      </footer>
    </main>
  )
}
