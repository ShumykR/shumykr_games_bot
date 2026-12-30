/** The match itself: the chart with both tracks, the tape and the instruments. */
import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { HULL, inRange, mayMove, SILENT_STEPS, way } from '../../sub/rules'
import { STATIONS, type Station } from '../../sub/crew'
import { cellAt, cellName, col, isSea, row, SEA } from '../../sub/sea'
import { advance, fits, segment, traceAt } from '../../sub/trace'
import { HEADINGS, type Cell, type Heard, type Order, type SubEvent, type SubView } from '../../sub/types'
import { read, write } from '../storage'
import boat from './boat.webp'
import { BLUE, BoatMark, Chart, pointOf, RED, Track, type Point } from './Chart'
import { Signals, type Crew } from './Crew'
import { Bridge, EMPTY, Engine, EngineHelp, engineLead, type Plan } from './Panel'
import type { SubUpdate } from './session'
import { sound } from './sound'
import { news, SHORT, signalText, T } from './text'

const between = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v))
const HIT_MS = 1700
const SIGNAL_MS = 4000
/** Whose each of the first hints is. */
const HINT_FOR = ['helm', 'trace', 'valve'] as const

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

function Clock({ endsAt, most = 25 }: { endsAt: number; most?: number }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [])
  const left = Math.max(0, Math.ceil((endsAt - now) / 1000))
  return <span className={`sub-clock${left <= 5 ? ' late' : ''}`}>{Math.min(most, left)}</span>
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
  const { abandoned } = view.over!
  const title = won ? (abandoned ? T.wonLeft : T.won) : winner === null ? (abandoned ? T.bothLeft : T.draw) : abandoned ? T.lostLeft : T.lost
  useEffect(() => (won ? sound.won() : sound.sinking()), [])
  const last = view.shots.filter((s) => s.turn === view.turn && (s.damage[0] || s.damage[1])).map((s) => cellName(s.cell))
  return (
    <div className={`sub-finale${won ? ' won' : ''}`} role="dialog" aria-modal="true" aria-label={title} data-testid="sub-finale">
      <h2>{title}</h2>
      <div className="sub-depth" aria-hidden="true">
        <img src={boat} alt="" />
        {!won && Array.from({ length: 9 }, (_, i) => <i key={i} style={{ left: `${28 + ((i * 37) % 46)}%`, animationDelay: `${i * 0.33}s` }} />)}
      </div>
      <p>{abandoned ? T.leftNote : T.lastShot(view.turn, last)}</p>
      <button type="button" className="sub-ready" data-testid="sub-to-debrief" onClick={onDone}>
        {T.toDebrief}
      </button>
    </div>
  )
}

/** Where to begin: chosen on the chart, unseen by the other. */
export function Placing({ onPlace, onMenu, given }: { onPlace: (cell: Cell) => void; onMenu: () => void; given?: { mayPick: boolean; cell: Cell | null; captain: string; endsAt: number; team: ReactNode } }) {
  const [picked, setCell] = useState<Cell | null>(null)
  const cell = given?.cell ?? picked
  const open = !given || (given.mayPick && given.cell === null)
  const say = given && given.cell !== null ? T.placedWait(cellName(given.cell)) : !open ? T.captainPlaces(given!.captain) : cell === null ? T.place : T.placed(cellName(cell))
  const pick = (kind: string, [c, r]: Point) => {
    if (open && kind !== 'up' && isSea(Math.floor(c), Math.floor(r))) setCell(cellAt(Math.floor(c), Math.floor(r)))
  }
  const held = useRef(false)
  return (
    <main className="sub sub-match" data-testid="sub-place">
      <header>
        <h1>{T.title}</h1>
        {given && <Clock endsAt={given.endsAt} most={30} />}
        <MenuButton onClick={onMenu} />
      </header>
      <Chart testid="sub-chart" onPoint={(kind, at) => ((held.current = kind === 'down' || (kind === 'move' && held.current)), held.current && pick(kind, at))}>
        {SEA.map((c) => (
          <circle key={c} className="sub-berth" cx={col(c) * 30 + 15} cy={row(c) * 30 + 15} r="2.500" />
        ))}
        {cell !== null && <BoatMark at={pointOf(cell)} color={BLUE} />}
      </Chart>
      <p className="sub-say" aria-live="polite">
        {say}
      </p>
      {given ? <div className="sub-team">{given.team}</div> : <img className="sub-waiting" src={boat} alt="" />}
      <footer>
        <button type="button" className="sub-ready" disabled={!open || cell === null} onClick={() => onPlace(cell!)}>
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

/** What the player chooses, over what the mates have chosen. */
function together(own: Plan, crew: Crew): Plan {
  const { order } = crew.shared
  const theirs = order.act && !crew.mine(order.act.t) ? order.act : null
  const helm = crew.mine('helm')
  return {
    move: helm ? own.move : order.move,
    quiet: helm ? own.quiet : order.move?.t === 'silent',
    act: theirs ?? (own.act && crew.mine(own.act.t) ? own.act : null),
    aiming: own.aiming && !theirs && crew.mine('torpedo'),
    charge: crew.mine('charge') ? own.charge : order.charge,
    valve: crew.mine('valve') ? own.valve : order.valve,
  }
}

interface Props extends SubUpdate {
  view: SubView
  onPut: (order: Order, ready: boolean) => void
  crew?: Crew
  onMenu: () => void
  onEnd: () => void
}

export function Match({ view, events, endsAt, onPut, crew, onMenu, onEnd }: Props) {
  const { me, foe, turn, side } = view
  const mine = (station: Station) => !crew || crew.mine(station)
  // After a reload what was chosen is still with the server.
  const [own, setPlan] = useState<Plan>(() => (crew ? { ...EMPTY, ...crew.shared.order, quiet: crew.shared.order.move?.t === 'silent' } : EMPTY))
  const plan = crew ? together(own, crew) : own
  const [tab, setTab] = useState<'bridge' | 'engine'>(crew?.mine('valve') && !crew.mine('sonar') ? 'engine' : 'bridge')
  const [signals, setSignals] = useState(false)
  const [marking, setMarking] = useState(false)
  const [called, setCalled] = useState<Crew['signal']>(null)
  const [help, setHelp] = useState(false)
  const [guess, setGuess] = useState<Point>(crew?.shared.trace ?? [6, 7])
  const [old, setOld] = useState<Point[]>([])
  const [say, setSay] = useState('')
  const [hit, setHit] = useState(false)
  const [finale, setFinale] = useState(false)
  const over = view.over !== null
  const [learning] = useState(() => read('sub.learnt') !== '1')
  const heardBefore = useRef(foe.heard.length)
  const wasAt = useRef(me.cell)
  const first = useRef(true)
  const heardSignal = useRef(crew?.signal?.id)
  const [shotFrom, setShotFrom] = useState(me.cell)
  const drag = useRef<{ from: Point; guess: Point } | null>(null)

  // The last turn keeps its number, so the end of the match counts as news too.
  // A new turn: the pencil follows what was heard, and the plan starts empty.
  useEffect(() => {
    let at = guess
    const fresh = foe.heard.slice(heardBefore.current)
    for (const [i, h] of fresh.entries()) {
      if (h.t === 'silent' || h.t === 'surface') setOld(traceAt(foe.heard.slice(0, heardBefore.current + i), at))
      at = advance([h], at)
    }
    heardBefore.current = foe.heard.length
    setGuess(at)
    if (!first.current) setPlan(EMPTY)
    first.current = false
    setMarking(false)
    drag.current = null
    setShotFrom(wasAt.current)
    wasAt.current = me.cell
    const hint = learning && !over && (turn > 3 || mine(HINT_FOR[turn - 1])) ? T.hints[turn - 1] : undefined
    const stuck = !over && HEADINGS.every((h) => !mayMove(me, { t: 'course', heading: h })) ? T.noWay : ''
    const said = [news(events, side), stuck].filter(Boolean).join(' ')
    setSay(said || hint || (crew && crew.size > 1 ? T.yourPart(STATIONS.filter(mine).map((s) => T.station[s]).join(', ')) : T.pickCourse))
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

  // The pencil of a mate is where the mate has put it.
  const pencil = crew && !crew.mine('trace') ? crew.shared.trace.join() : null
  useEffect(() => {
    if (pencil !== null) setGuess(crew!.shared.trace)
  }, [pencil, turn])

  // A mate was first with the other instrument: ours is put away, not kept for later unseen.
  const beaten = crew !== undefined && own.act !== null && plan.act !== own.act
  useEffect(() => {
    if (beaten) setPlan((p) => ({ ...p, act: null, aiming: false }))
  }, [beaten])

  const signal = crew?.signal
  useEffect(() => {
    if (!signal || signal.id === heardSignal.current) return
    heardSignal.current = signal.id
    setCalled(signal)
    sound.called()
    const timer = setTimeout(() => setCalled(null), SIGNAL_MS)
    return () => clearTimeout(timer)
  }, [signal?.id])

  const change = (part: Partial<Plan>) => {
    const next = { ...plan, ...part }
    setPlan(next)
    onPut(next, false)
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
    if (marking) {
      const [c, r] = [Math.floor(at[0]), Math.floor(at[1])]
      if (kind !== 'down' || !isSea(c, r)) return
      crew!.onMark(cellAt(c, r))
      return setMarking(false)
    }
    if ((plan.aiming || plan.act?.t === 'torpedo') && mine('torpedo')) {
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
    else if (drag.current && track && mine('trace')) {
      const { from, guess: start } = drag.current
      const next: Point = [between(start[0] + Math.round(at[0] - from[0]), 0, 11), between(start[1] + Math.round(at[1] - from[1]), 0, 9)]
      if (next[0] === guess[0] && next[1] === guess[1]) return
      setGuess(next)
      crew?.onTrace(next)
      setSay(fits(foe.heard, next) ? T.fits(cellName(cellAt(...next))) : T.fitsNot)
    }
  }

  const ahead = plan.move && plan.move.t !== 'surface' ? way(me, plan.move.heading, plan.move.t === 'silent' ? SILENT_STEPS : 1) : null
  const aimed = plan.act?.t === 'torpedo' ? plan.act.cell : null
  const lacks = mine('helm') && !plan.move
  const label = crew && !crew.working ? T.watching : crew?.ready ? T.waiting : plan.aiming ? T.pickTarget : lacks ? T.pickCourse : T.ready
  const line = marking ? T.marking : crew && !crew.working && !over ? T.watchingNote : crew?.ready && !over ? T.waitingFor(crew.waiting) : tab === 'engine' ? engineLead(me, crew) : say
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
        {crew?.shared.marks.map(({ by, cell }) => (
          <g key={by} className="sub-pin" transform={`translate(${col(cell) * 30 + 15} ${row(cell) * 30 + 15})`}>
            <path d="M0 0L-9-13A11 11 0 1 1 9-13Z" />
            <text y="-14">{[...crew.nick(by)][0]}</text>
          </g>
        ))}
        <g key={`${turn}${over}`}>{<Effects events={events} from={shotFrom} side={side} />}</g>
      </Chart>
      <div className="sub-line">
        <p className="sub-say" aria-live="polite" data-testid="sub-say">
          {called && crew ? (
            <strong>
              {crew.nick(called.by)}: {signalText(called.signal, called.heading)}
            </strong>
          ) : (
            line
          )}
        </p>
        {crew && crew.size > 1 && (
          <button type="button" className="sub-flag" aria-label={T.signals} data-testid="sub-flag" disabled={over} onClick={() => setSignals(true)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 21V3M6 4h12l-3 4 3 4H6" />
            </svg>
          </button>
        )}
      </div>
      <Tape heard={foe.heard} />
      <section className="sub-panel">{tab === 'bridge' ? <Bridge boat={me} plan={plan} onPlan={change} crew={crew} /> : <Engine boat={me} plan={plan} onPlan={change} crew={crew} />}</section>
      <footer>
        <button type="button" className={`sub-tab${tab === 'bridge' && me.owed !== null && mine('valve') ? ' news' : ''}`} data-testid="sub-tab" onClick={turnTo}>
          {tab === 'bridge' ? T.engine : T.bridge}
        </button>
        <button type="button" className={`sub-tab${plan.move?.t === 'surface' ? ' on' : ''}`} data-system="surface" aria-pressed={plan.move?.t === 'surface'} disabled={!mine('helm')} onClick={surface}>
          {T.surface}
        </button>
        <button type="button" className={`sub-ready${crew?.ready ? ' waits' : ''}`} data-testid="sub-ready" disabled={lacks || plan.aiming || over || (crew && !crew.working)} onClick={() => onPut(plan, !crew?.ready)}>
          {label}
        </button>
      </footer>
      {signals && crew && !over && <Signals onSignal={crew.onSignal} onMark={() => (setSignals(false), setMarking(true))} onClose={() => setSignals(false)} />}
      {help && <EngineHelp onClose={closeHelp} />}
      {hit && <Hit key={`${turn}${over}`} events={events} side={side} onDone={() => (setHit(false), setFinale(over))} />}
      {finale && <Finale view={view} onDone={onEnd} />}
    </main>
  )
}
