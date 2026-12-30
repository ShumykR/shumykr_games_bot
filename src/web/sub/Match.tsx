/** The match itself: the chart with both tracks, the tape and the instruments. */
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { HULL, inRange, mayMove, SILENT_STEPS, way } from '../../sub/rules'
import { cellAt, cellName, col, isSea, offset, row, SEA } from '../../sub/sea'
import { fits, segment, traceAt } from '../../sub/trace'
import { HEADINGS, type Cell, type Heard, type SubEvent, type SubView } from '../../sub/types'
import { read, write } from '../storage'
import boat from './boat.webp'
import { BLUE, BoatMark, Chart, pointOf, RED, Track, type Point } from './Chart'
import { Bridge, EMPTY, Engine, EngineHelp, engineLead, type Plan } from './Panel'
import type { SubSession, SubUpdate } from './session'
import { sound } from './sound'
import { news, SHORT, T } from './text'

const between = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v))
const HIT_MS = 1700

const Hull = ({ n, label, foe }: { n: number; label: string; foe?: boolean }) => (
  <span className={`sub-hull${foe ? ' foe' : ''}`} role="img" aria-label={`${label}: ${n}`} data-hull={n}>
    <svg viewBox="0 0 12 12" aria-hidden="true">
      <path d={foe ? 'M6 1L11.500 11H.5Z' : 'M6 0L11 6L6 12L1 6Z'} />
    </svg>
    {Array.from({ length: HULL }, (_, i) => (
      <i key={i} className={i < n ? 'full' : ''} />
    ))}
  </span>
)

function Clock({ endsAt }: { endsAt: number }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [])
  const left = Math.max(0, Math.ceil((endsAt - now) / 1000))
  return <span className={`sub-clock${left <= 5 ? ' late' : ''}`}>{Math.min(25, left)}</span>
}

function Tape({ heard }: { heard: Heard[] }) {
  const said = heard.flatMap((h, i) => (h.t === 'course' ? [[i, SHORT[h.heading]]] : h.t === 'silent' ? [[i, T.tapeSilent]] : h.t === 'surface' ? [[i, T.tapeUp]] : []) as [number, string][])
  return (
    <div className="sub-tape" aria-label={T.tape} data-testid="sub-tape">
      {said.length ? said.slice(-14).map(([i, text]) => <span key={i}>{text}</span>) : <em>{T.tapeEmpty}</em>}
    </div>
  )
}

/** What the instruments say of the enemy's present place: a line of the grid or a district. */
function Seen({ heard }: { heard: Heard[] }) {
  let from = heard.length - 1
  while (from > 0 && heard[from].t !== 'course' && heard[from].t !== 'silent' && heard[from].t !== 'surface') from--
  return heard.slice(Math.max(0, from)).map((h, i) => {
    if (h.t === 'sonar') return <rect key={i} className="sub-seen" {...(h.axis === 'row' ? { x: 0, y: h.at * 30, width: 360, height: 30 } : { x: h.at * 30, y: 0, width: 30, height: 300 })} />
    if (h.t !== 'surface' && h.t !== 'district') return null
    const r = Math.floor(h.district / 3)
    return <rect key={i} className="sub-seen" x={(h.district % 3) * 120} y={r * 120} width="120" height={r === 2 ? 60 : 120} />
  })
}

/** The torpedoes and the sonar of the turn just played. Keyed by the turn, so that it plays once. */
function Effects({ events, from, side }: { events: SubEvent[]; from: Cell; side: number }) {
  const mid = (cell: Cell) => [col(cell) * 30 + 15, row(cell) * 30 + 15]
  const [x, y] = mid(from)
  return events.map((e, i) => {
    if (e.t === 'torpedo') {
      const [a, b] = mid(e.cell)
      return (
        <g key={i}>
          {e.by === side && <path className="sub-wake" d={`M${x} ${y}L${a} ${b}`} pathLength="1" />}
          <circle className="sub-blast" cx={a} cy={b} r="45" />
          <circle className="sub-flash" cx={a} cy={b} r="22" />
        </g>
      )
    }
    if (e.t === 'sonar' && e.by === side) return [0, 1, 2].map((n) => <circle key={`${i}${n}`} className="sub-ping" style={{ animationDelay: `${n * 0.25}s` }} cx={x} cy={y} r="230" />)
    return null
  })
}

function Hit({ events, side, onDone }: { events: SubEvent[]; side: number; onDone: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onDone, HIT_MS)
    return () => clearTimeout(timer)
  }, [])
  const [ours, theirs] = events.reduce((sum, e) => (e.t === 'torpedo' ? [sum[0] + e.damage[side], sum[1] + e.damage[1 - side]] : sum), [0, 0])
  return (
    <div className={`sub-hit${theirs ? '' : ' ours'}`} role="status" onClick={onDone}>
      <strong>{theirs ? T.hit : T.hitUs}</strong>
      <span>
        {[theirs && `${T.theirHull} −${theirs}`, ours && `${T.ourHull} −${ours}`].filter(Boolean).join(', ')}
      </span>
    </div>
  )
}

/** The end of a match. It stays until the player goes on to the debrief. */
function Finale({ view, onDone }: { view: SubView; onDone: () => void }) {
  const { winner } = view.over!
  const won = winner === view.side
  useEffect(() => (won ? sound.won() : sound.sinking()), [])
  const last = view.shots.filter((s) => s.turn === view.turn && (s.damage[0] || s.damage[1])).map((s) => cellName(s.cell))
  return (
    <div className={`sub-finale${won ? ' won' : ''}`} role="dialog" aria-modal="true" aria-label={won ? T.won : winner === null ? T.draw : T.lost} data-testid="sub-finale">
      <h2>{won ? T.won : winner === null ? T.draw : T.lost}</h2>
      <div className="sub-depth" aria-hidden="true">
        <img src={boat} alt="" />
        {!won && Array.from({ length: 9 }, (_, i) => <i key={i} style={{ left: `${28 + ((i * 37) % 46)}%`, animationDelay: `${i * 0.33}s` }} />)}
      </div>
      <p>{T.lastShot(view.turn, last)}</p>
      <button type="button" className="sub-ready" data-testid="sub-to-debrief" onClick={onDone}>
        {T.toDebrief}
      </button>
    </div>
  )
}

/** Where to begin: chosen on the chart, unseen by the other. */
export function Placing({ onPlace, onMenu }: { onPlace: (cell: Cell) => void; onMenu: () => void }) {
  const [cell, setCell] = useState<Cell | null>(null)
  const pick = (kind: string, [c, r]: Point) => {
    if (kind !== 'up' && isSea(Math.floor(c), Math.floor(r))) setCell(cellAt(Math.floor(c), Math.floor(r)))
  }
  const held = useRef(false)
  return (
    <main className="sub sub-match" data-testid="sub-place">
      <header>
        <h1>{T.title}</h1>
        <MenuButton onClick={onMenu} />
      </header>
      <Chart testid="sub-chart" onPoint={(kind, at) => ((held.current = kind === 'down' || (kind === 'move' && held.current)), held.current && pick(kind, at))}>
        {SEA.map((c) => (
          <circle key={c} className="sub-berth" cx={col(c) * 30 + 15} cy={row(c) * 30 + 15} r="2.500" />
        ))}
        {cell !== null && <BoatMark at={pointOf(cell)} color={BLUE} />}
      </Chart>
      <p className="sub-say" aria-live="polite">
        {cell === null ? T.place : T.placed(cellName(cell))}
      </p>
      <img className="sub-waiting" src={boat} alt="" />
      <footer>
        <button type="button" className="sub-ready" disabled={cell === null} onClick={() => onPlace(cell!)}>
          {T.dive}
        </button>
      </footer>
    </main>
  )
}

/** `menu-button` is what the back button of Telegram presses. */
export const MenuButton = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className="sub-menu menu-button" aria-label={T.menu} onClick={onClick}>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  </button>
)

interface Props extends SubUpdate {
  view: SubView
  session: SubSession
  onMenu: () => void
  onEnd: () => void
}

export function Match({ view, events, endsAt, session, onMenu, onEnd }: Props) {
  const { me, foe, turn, side } = view
  const [plan, setPlan] = useState<Plan>(EMPTY)
  const [tab, setTab] = useState<'bridge' | 'engine'>('bridge')
  const [help, setHelp] = useState(false)
  const [guess, setGuess] = useState<Point>([6, 7])
  const [old, setOld] = useState<Point[]>([])
  const [say, setSay] = useState('')
  const [hit, setHit] = useState(false)
  const [finale, setFinale] = useState(false)
  const over = view.over !== null
  const [learning] = useState(() => read('sub.learnt') !== '1')
  const heardBefore = useRef(foe.heard.length)
  const wasAt = useRef(me.cell)
  const [shotFrom, setShotFrom] = useState(me.cell)
  const drag = useRef<{ from: Point; guess: Point } | null>(null)

  // The last turn keeps its number, so the end of the match counts as news too.
  // A new turn: the pencil follows what was heard, and the plan starts empty.
  useEffect(() => {
    let at = guess
    const fresh = foe.heard.slice(heardBefore.current)
    for (const [i, h] of fresh.entries()) {
      if (h.t === 'course') at = [at[0] + offset(h.heading)[0], at[1] + offset(h.heading)[1]]
      if (h.t === 'silent' || h.t === 'surface') setOld(traceAt(foe.heard.slice(0, heardBefore.current + i), at))
    }
    heardBefore.current = foe.heard.length
    setGuess([between(at[0], 0, 11), between(at[1], 0, 9)])
    setPlan(EMPTY)
    drag.current = null
    setShotFrom(wasAt.current)
    wasAt.current = me.cell
    const hint = learning && !over ? T.hints[turn - 1] : undefined
    const stuck = !over && HEADINGS.every((h) => !mayMove(me, { t: 'course', heading: h })) ? T.noWay : ''
    const said = [news(events, side), stuck].filter(Boolean).join(' ')
    setSay(said || hint || T.pickCourse)
    if (learning && turn > 3) write('sub.learnt', '1')
    if (events.length) {
      const damaged = events.some((e) => e.t === 'torpedo' && (e.damage[0] || e.damage[1]))
      setHit(damaged)
      setHelp(false)
      if (over && !damaged) setFinale(true)
      if (events.some((e) => e.t === 'torpedo')) sound.blast(damaged)
      for (const e of events) if (e.t === 'sonar') e.by === side ? sound.ping() : sound.touched()
      sound.engine()
      sound.overheard()
    }
    if (!said || !hint) return
    const timer = setTimeout(() => setSay(hint), 4000)
    return () => clearTimeout(timer)
  }, [turn, over])

  const change = (part: Partial<Plan>) => {
    const next = { ...plan, ...part }
    setPlan(next)
    session.put(next, false)
    sound.click()
    if (part.aiming) {
      setTab('bridge')
      setSay(T.aiming)
    }
  }

  const turnTo = () => {
    setTab(tab === 'bridge' ? 'engine' : 'bridge')
    if (tab === 'bridge' && read('sub.engine') !== '1') setHelp(true)
  }
  const closeHelp = () => {
    write('sub.engine', '1')
    setHelp(false)
  }

  const surface = () => {
    const undo = plan.move?.t === 'surface'
    change({ quiet: false, move: undo ? null : { t: 'surface' } })
    if (!undo) setSay(T.surfaceNote)
  }

  const trace = useMemo(() => traceAt(foe.heard, guess), [foe.heard, guess])
  const right = useMemo(() => fits(foe.heard, guess), [foe.heard, guess])
  const track = segment(foe.heard).some((h) => h.t === 'course') || foe.heard.length > 0

  const point = (kind: 'down' | 'move' | 'up', at: Point, _: PointerEvent) => {
    if (plan.aiming || plan.act?.t === 'torpedo') {
      if (kind === 'down') drag.current = { from: at, guess }
      if (drag.current && kind !== 'up') {
        const cell = cellAt(Math.floor(at[0]), Math.floor(at[1]))
        const inside = isSea(Math.floor(at[0]), Math.floor(at[1])) && inRange(me.cell, cell)
        if (inside && (plan.act?.t !== 'torpedo' || plan.act.cell !== cell)) change({ act: { t: 'torpedo', cell }, aiming: false })
      }
      if (kind === 'up') drag.current = null
      return
    }
    if (kind === 'down') drag.current = { from: at, guess }
    else if (kind === 'up') drag.current = null
    else if (drag.current && track) {
      const { from, guess: start } = drag.current
      const next: Point = [between(start[0] + Math.round(at[0] - from[0]), 0, 11), between(start[1] + Math.round(at[1] - from[1]), 0, 9)]
      if (next[0] === guess[0] && next[1] === guess[1]) return
      setGuess(next)
      setSay(fits(foe.heard, next) ? T.fits(cellName(cellAt(...next))) : T.fitsNot)
    }
  }

  const ahead = plan.move && plan.move.t !== 'surface' ? way(me, plan.move.heading, plan.move.t === 'silent' ? SILENT_STEPS : 1) : null
  const aimed = plan.act?.t === 'torpedo' ? plan.act.cell : null
  const label = plan.aiming ? T.pickTarget : plan.move ? T.ready : T.pickCourse
  const [gx, gy] = [guess[0] * 30 + 15, guess[1] * 30 + 15]

  return (
    <main className="sub sub-match" data-testid="sub-match" data-turn={turn}>
      <header>
        <h1>
          {T.turn} {turn}
        </h1>
        {endsAt !== null && <Clock endsAt={endsAt} />}
        <Hull n={me.hull} label={T.hull} />
        <Hull n={foe.hull} label={T.foeHull} foe />
        <MenuButton onClick={onMenu} />
      </header>
      <Chart testid="sub-chart" onPoint={point}>
        <Seen heard={foe.heard} />
        {(plan.aiming || aimed !== null) &&
          SEA.filter((c) => inRange(me.cell, c)).map((c) => {
            const near = Math.max(Math.abs(col(c) - col(me.cell)), Math.abs(row(c) - row(me.cell))) < 2
            return <rect key={c} className={`sub-reach${near ? ' near' : ''}`} x={col(c) * 30 + 2} y={row(c) * 30 + 2} width="26" height="26" />
          })}
        <Track points={old} color={RED} old />
        <Track points={me.trail.map(pointOf)} color={BLUE} />
        {ahead && <Track points={[me.cell, ...ahead].map(pointOf)} color={BLUE} dashed />}
        <BoatMark at={pointOf(me.cell)} from={me.trail.length > 1 ? pointOf(me.trail[me.trail.length - 2]) : undefined} color={BLUE} />
        {track && (
          <g opacity={plan.aiming ? 0.5 : right ? 0.95 : 0.6}>
            <Track points={trace} color={RED} dashed={!right} />
            <circle cx={gx} cy={gy} r="14" fill={right ? '#c8432d2b' : 'none'} stroke={RED} strokeWidth="3" strokeDasharray={right ? undefined : '5 5'} />
            {!right && <path d={`M${gx - 6} ${gy - 6}l12 12m0-12l-12 12`} stroke={RED} strokeWidth="3" />}
          </g>
        )}
        {aimed !== null && (
          <g className="sub-aim" transform={`translate(${col(aimed) * 30 + 15} ${row(aimed) * 30 + 15})`}>
            <rect x="-45" y="-45" width="90" height="90" />
            <circle r="13" />
            <path d="M0-21V-7M0 7V21M-21 0H-7M7 0H21" />
            <g transform={`translate(${between(0, 34 - col(aimed) * 30, 326 - col(aimed) * 30)} ${row(aimed) < 2 ? 46 : -40})`}>
              <path d="M-26-14H26V12H-26Z" />
              <text y="6">{cellName(aimed)}</text>
            </g>
          </g>
        )}
        <g key={`${turn}${over}`}>{<Effects events={events} from={shotFrom} side={side} />}</g>
      </Chart>
      <p className="sub-say" aria-live="polite" data-testid="sub-say">
        {tab === 'engine' ? engineLead(me) : say}
      </p>
      <Tape heard={foe.heard} />
      <section className="sub-panel">{tab === 'bridge' ? <Bridge boat={me} plan={plan} onPlan={change} /> : <Engine boat={me} plan={plan} onPlan={change} />}</section>
      <footer>
        <button type="button" className={`sub-tab${tab === 'bridge' && me.owed !== null ? ' news' : ''}`} data-testid="sub-tab" onClick={turnTo}>
          {tab === 'bridge' ? T.engine : T.bridge}
        </button>
        <button type="button" className={`sub-tab${plan.move?.t === 'surface' ? ' on' : ''}`} data-system="surface" aria-pressed={plan.move?.t === 'surface'} onClick={surface}>
          {T.surface}
        </button>
        <button type="button" className="sub-ready" data-testid="sub-ready" disabled={!plan.move || plan.aiming || over} onClick={() => session.put(plan, true)}>
          {label}
        </button>
      </footer>
      {help && <EngineHelp onClose={closeHelp} />}
      {hit && <Hit key={`${turn}${over}`} events={events} side={side} onDone={() => (setHit(false), setFinale(over))} />}
      {finale && <Finale view={view} onDone={onEnd} />}
    </main>
  )
}
