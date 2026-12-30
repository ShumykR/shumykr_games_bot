/** The instruments under the chart: the bridge and the engine room. */
import { chargeTo, chooseValve, COST, jammed, mayMove, mends, PIPES, pipeOf, usable, valvesLeft, works } from '../../sub/rules'
import { cellName } from '../../sub/sea'
import { HEADINGS, SYSTEMS, type Boat, type Heading, type Order, type System } from '../../sub/types'
import type { Crew } from './Crew'
import { SHORT, systemName, T, toward } from './text'

export interface Plan extends Order {
  quiet: boolean // the compass gives a silent run
  aiming: boolean
}
export const EMPTY: Plan = { move: null, act: null, charge: null, valve: null, quiet: false, aiming: false }

interface Props {
  boat: Boat
  plan: Plan
  onPlan: (change: Partial<Plan>) => void
  crew?: Crew // then only some of it is in the player's hands
}

const STAR = 'M100 74l6 20 20 6-20 6-6 20-6-20-20-6 20-6z'

export function Compass({ boat, plan, onPlan, crew }: Props) {
  const locked = !!crew && !crew.mine('helm')
  const chosen = plan.move && plan.move.t !== 'surface' ? plan.move.heading : null
  const pick = (heading: Heading) => onPlan({ move: { t: plan.quiet ? 'silent' : 'course', heading } })
  return (
    <svg className={`sub-compass${plan.quiet ? ' quiet' : ''}${locked ? ' locked' : ''}`} viewBox="0 0 200 200">
      <circle cx="100" cy="100" r="97" className="sub-dial" />
      {Array.from({ length: 36 }, (_, i) => (
        <path key={i} d={`M100 7v${i % 9 ? 5 : 0}`} stroke="#8fa3a8" transform={`rotate(${i * 10} 100 100)`} />
      ))}
      <path d={STAR} fill="#c9a15a" />
      {HEADINGS.map((h) => {
        const free = mayMove(boat, { t: plan.quiet ? 'silent' : 'course', heading: h })
        const ok = free && !locked
        const [x, y] = [[100, 48], [155, 107], [100, 166], [45, 107]][h]
        return (
          <g
            key={h}
            role="button"
            data-heading={h}
            tabIndex={ok ? 0 : -1}
            aria-label={T.course(h)}
            aria-pressed={chosen === h}
            aria-disabled={!ok}
            className={free ? undefined : 'shut'}
            onClick={() => ok && pick(h)}
            onKeyDown={(e) => ok && (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), pick(h))}
          >
            <path d="M100 12L134 46L125 75H75L66 46Z" transform={`rotate(${h * 90} 100 100)`} />
            <text x={x} y={y}>
              {SHORT[h]}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

const Pips = ({ n, of }: { n: number; of: number }) => (
  <span className="sub-pips" aria-hidden="true">
    {Array.from({ length: of }, (_, i) => (
      <i key={i} className={i < n ? 'full' : ''} />
    ))}
  </span>
)

export function Bridge(props: Props) {
  const { boat, plan, onPlan, crew } = props
  const act = plan.act?.t
  const taken = !!crew && plan.act !== null && !crew.mine(plan.act.t)
  const button = (system: System, on: boolean, note: string, run: () => void) => {
    const mine = !crew || crew.mine(system === 'silent' ? 'helm' : system)
    const blocked = system !== 'silent' && taken && !on
    const small = !works(boat, system) ? T.broken : !mine && !on ? crew!.holder(system === 'silent' ? 'helm' : system) : blocked ? T.otherAct : note
    return (
      <button type="button" className={`sub-system${on ? ' on' : ''}`} data-system={system} aria-pressed={on} disabled={!usable(boat, system) || !mine || blocked} onClick={run}>
        <b>{systemName(system)}</b>
        <small>{small}</small>
        <Pips n={boat.charge[system]} of={COST[system]} />
        <span className="sub-hidden">{T.charge(boat.charge[system], COST[system])}</span>
      </button>
    )
  }
  const aimed = plan.aiming || act === 'torpedo'
  const axis = plan.act?.t === 'sonar' ? plan.act.axis : null
  return (
    <div className="sub-bridge">
      <Compass {...props} />
      <div className="sub-systems">
        {button('torpedo', aimed, plan.act?.t === 'torpedo' ? T.target(cellName(plan.act.cell)) : aimed ? T.aim : '−2, до 4 клітинок', () => onPlan(aimed ? { aiming: false, act: null } : { aiming: true, act: null }))}
        {/* A tap asks for the row, another for the column, a third for nothing. */}
        {button('sonar', !!axis, axis ? T[axis] : 'рядок чи стовпець', () => onPlan({ aiming: false, act: axis === 'col' ? null : { t: 'sonar', axis: axis ? 'col' : 'row' } }))}
        {button('silent', plan.quiet, T.twoCells, () => onPlan({ quiet: !plan.quiet, move: null }))}
      </div>
    </div>
  )
}

/** What the engine room asks this turn, and which pipe is a step from being mended. */
export function engineLead(boat: Boat, crew?: Crew): string {
  if (crew && !crew.mine('valve')) return T.valvesBy(crew.holder('valve'))
  const { owed } = boat
  const last = HEADINGS.flatMap((h) => SYSTEMS.filter((s) => mends(boat, s, h)).map((s) => ({ s, h, pipe: pipeOf(s, h) })))
  const here = last.find((v) => v.h === owed)
  if (here) return `${T.engineShort(here.h)} ${T.lastHere(here.s, here.pipe)}`
  const lead = owed !== null && !valvesLeft(boat).length ? T.engineFull(owed) : last.length && owed !== null ? T.engineShort(owed) : T.engineLead(owed)
  return last.length ? `${lead} ${T.lastThere(last[0].s, last[0].h, last[0].pipe)}` : lead
}

const SIGNS = ['M0-7A7 7 0 1 1 0 7A7 7 0 1 1 0-7Z', 'M-6.500-6.500H6.500V6.500H-6.500Z', 'M0-9L2.500-3L9-2.500L4 1.500L5.500 8L0 4.500L-5.500 8L-4 1.500L-9-2.500L-2.500-3Z', 'M3.500-8A8.500 8.500 0 1 0 3.500 8A9.500 9.500 0 0 1 3.500-8Z']

function Valve({ pipe, broken }: { pipe: number; broken?: boolean }) {
  return (
    <svg viewBox="-20 -20 40 40" aria-hidden="true">
      <circle r="16" />
      <path className="sign" d={SIGNS[pipe]} />
      {broken && <path className="cross" d="M-10-10L10 10M10-10L-10 10" />}
    </svg>
  )
}

/** A pipe goes a column to the right with every row; past the edge it comes back from the other side. */
function Pipes({ boat }: { boat: Boat }) {
  return (
    <svg className="sub-pipes" viewBox="0 0 4 3" preserveAspectRatio="none" aria-hidden="true">
      {PIPES.map((pipe, i) => {
        const due = SYSTEMS.some((s) => mends(boat, s, pipe[s]))
        const d = SYSTEMS.slice(1).map((s, r) => {
          const [from, to] = [pipe[SYSTEMS[r]] + 0.5, pipe[s] + 0.5]
          return to > from ? `M${from} ${r + 0.5}L${to} ${r + 1.5}` : `M${from} ${r + 0.5}L4 ${r + 1}M0 ${r + 1}L${to} ${r + 1.5}`
        })
        return <path key={i} className={`pipe${i + 1}${due ? ' due' : ''}`} d={d.join('')} />
      })}
    </svg>
  )
}

/** Shown at the first visit to the engine room. */
export function EngineHelp({ onClose }: { onClose: () => void }) {
  const pictures = [<Valve pipe={0} />, <Valve pipe={0} broken />, <Valve pipe={2} />, <Valve pipe={3} />, <Pips n={2} of={3} />]
  return (
    <div className="sub-overlay" role="dialog" aria-modal="true" aria-label={T.helpTitle} data-testid="sub-engine-help">
      <h2>{T.helpTitle}</h2>
      <ul className="sub-help">
        {T.help.map((text, i) => (
          <li key={i}>
            <span className={`sub-valve pipe${[1, 1, 3, 4, 1][i]}${i === 1 ? ' broken' : ''}${i === 3 ? ' last' : ''}`}>{pictures[i]}</span>
            {text}
          </li>
        ))}
      </ul>
      <button type="button" className="sub-ready" onClick={onClose}>
        {T.close}
      </button>
    </div>
  )
}

export function Engine({ boat, plan, onPlan, crew }: Props) {
  const charges = !crew || crew.mine('charge')
  const valves = !crew || crew.mine('valve')
  const giving = plan.valve ?? chooseValve(boat)
  const charging = chargeTo(boat, plan.charge)
  return (
    <div className="sub-engine">
      <div className="sub-valves">
        <Pipes boat={boat} />
        <span className="sub-corner">{T.chargeHere}</span>
        {HEADINGS.map((h) => (
          <span key={h} className={`sub-head${h === boat.owed ? ' owed' : ''}${jammed(boat, h) ? ' jammed' : ''}`} title={toward(h)}>
            {SHORT[h]}
          </span>
        ))}
        {SYSTEMS.map((s) => {
          const full = boat.charge[s] >= COST[s]
          return [
            <button key={s} type="button" className={`sub-charge${charging === s ? ' on' : ''}${works(boat, s) ? '' : ' broken'}`} data-charge={s} aria-pressed={charging === s} disabled={full || !charges} onClick={() => onPlan({ charge: s })}>
              <b>{systemName(s)}</b>
              <Pips n={boat.charge[s]} of={COST[s]} />
              <span className="sub-hidden">{T.charge(boat.charge[s], COST[s])}</span>
            </button>,
            ...HEADINGS.map((h) => {
              const broken = boat.broken[s][h]
              const open = h === boat.owed && !broken
              const pipe = pipeOf(s, h)
              const last = mends(boat, s, h)
              return (
                <button
                  key={s + h}
                  type="button"
                  className={`sub-valve pipe${pipe + 1}${last ? ' last' : ''}${broken ? ' broken' : ''}${open ? ' open' : ''}${open && giving === s ? ' giving' : ''}`}
                  data-valve={`${s}${h}`}
                  aria-label={T.valve(s, h, pipe) + (broken ? `, ${T.broken}` : last ? `, ${T.lastValve}` : '')}
                  aria-pressed={open && giving === s}
                  disabled={!open || !valves}
                  onClick={() => onPlan({ valve: s })}
                >
                  <Valve pipe={pipe} broken={broken} />
                </button>
              )
            }),
          ]
        })}
      </div>
    </div>
  )
}
