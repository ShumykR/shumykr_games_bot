/** The card that lies over the fair, and the points on it. */
import { useState } from 'react'
import type { Result } from '../../crowd/fair'
import { TRACES } from './scene'
import { T } from './text'

/** `folds`: the card can be put aside to look at the fair under it. */
export function Card({ title, testid, folds = false, children }: { title: string; testid?: string; folds?: boolean; children: React.ReactNode }) {
  const [folded, setFolded] = useState(false)
  return (
    <section className="crowd-card" data-testid={testid}>
      <h1>{title}</h1>
      {!folded && children}
      {folds && (
        <button type="button" className="plain" data-testid="crowd-fold" onClick={() => setFolded(!folded)}>
          {folded ? T.unfold : T.fold}
        </button>
      )}
    </section>
  )
}

export interface Row {
  /** At the fair; none for whoever sat the round out. */
  seat?: number
  name: string
  you: boolean
  bot?: boolean
  result?: Result
  /** Of all the rounds. */
  total: number
}
export const sorted = (rows: Row[]) => rows.sort((a, b) => b.total - a.total || (b.result?.points ?? 0) - (a.result?.points ?? 0))

/** `match`: the points are of several rounds. */
export function Points({ rows, nameOf, me, match = false }: { rows: Row[]; nameOf: (seat: number) => string; me?: number; match?: boolean }) {
  const results = rows.flatMap((r) => (r.result ? [r.result] : []))
  const wrong = results.reduce((n, r) => n + r.missed, 0)
  return (
    <>
      <ol className="crowd-table" data-testid="crowd-results">
        {rows.map(({ seat, name, you, bot, result: r, total }, i) => (
          <li key={i}>
            <i style={{ background: seat === undefined ? undefined : TRACES[seat] }} />
            <span>
              <b>{you ? T.you : name}</b>
              {bot && `${T.computer} · `}
              {r ? (you ? T.yourLine : T.line)(r.errands, r.end, r.first, r.found.map((s) => (s === me ? T.youToo : nameOf(s))), r.rung) : T.satOut}
            </span>
            <strong>
              {match ? `+${r?.points ?? 0}` : T.points(r?.points ?? 0)}
              {match && <small>{T.total(total)}</small>}
            </strong>
          </li>
        ))}
      </ol>
      <p className="crowd-note">{T.mistakes(wrong, results.reduce((n, r) => n + r.found.length, wrong))}</p>
    </>
  )
}
