/** What lies over the kitchen: the same cards alone and with friends. */
import { useState } from 'react'
import { NOTE, SIGNS, type Sign } from '../../kitchen/cook'
import { dishOf, type DishId, type Food } from '../../kitchen/food'
import type { Medal } from '../../kitchen/medals'
import { menuOf, type Result, type Shift } from '../../kitchen/party'
import { navigate } from '../router'
import { Icon, Star } from './icons'
import { isMuted, setMuted } from './sound'
import type { Pictures } from './Stage'
import { T } from './text'

/** A cook by their number; null is the one who looks at the screen. */
export type Names = (cook: number) => string | null
const called = (names: Names, cook: number) => names(cook) ?? T.you

export function Card({ title, testid, children }: { title?: string; testid?: string; children: React.ReactNode }) {
  return (
    <section className="kit-card" data-testid={testid}>
      {title && <h1>{title}</h1>}
      {children}
    </section>
  )
}
/** What goes into a dish, in pictures: a knife marks what is to be cut. */
export function Recipe({ id, pictures, small }: { id: DishId; pictures: Pictures; small?: boolean }) {
  const d = dishOf(id)
  const extra = (['water', 'salt', 'sugar'] as const).filter((x) => d[x])
  return (
    <ul className={`kit-recipe${small ? ' small' : ''}`}>
      <li className="vessel">
        <Icon of={d.pot} />
        {!small && <small>{T.pot[d.pot]}</small>}
      </li>
      {d.roll && (
        <li>
          <img src={pictures[d.roll[0]]} alt={small ? T.inside(d.roll[1], d.roll[0]) : ''} />
          <i className="fill">
            <img src={pictures[d.roll[1]]} alt="" />
          </i>
          {!small && <small>{T.inside(d.roll[1], d.roll[0])}</small>}
        </li>
      )}
      {(Object.entries(d.need) as [Food, boolean][]).filter(([food]) => !d.roll?.includes(food)).map(([food, cut]) => (
        <li key={food}>
          <img src={pictures[food]} alt={small ? T.food[food] : ''} />
          {cut && (
            <i role="img" aria-label={T.cut}>
              <Icon of="knife" />
            </i>
          )}
          {!small && <small>{T.food[food]}</small>}
        </li>
      ))}
      {extra.map((x) => (
        <li key={x}>
          <Icon of={x} />
          {!small && <small>{T.tool[x]}</small>}
        </li>
      ))}
    </ul>
  )
}
export const Paper = ({ note }: { note: readonly Sign[] }) =>
  note.length ? (
    <ul className="kit-paper" aria-label={T.note}>
      {note.map((s) => (
        <li key={s}>
          <Icon of={s} />
          <small>{T.sign[s]}</small>
        </li>
      ))}
    </ul>
  ) : (
    <p className="kit-small">{T.emptyNote}</p>
  )

export const Games = () => (
  <button type="button" className="plain" onClick={() => navigate('/games')}>
    {T.games}
  </button>
)
export function Rules({ onClose }: { onClose: () => void }) {
  return (
    <Card title={T.how}>
      <ol>
        {T.rules.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ol>
      <button type="button" onClick={onClose}>
        {T.close}
      </button>
    </Card>
  )
}
export function Mute() {
  const [silent, setSilent] = useState(isMuted)
  return (
    <button
      type="button"
      className="kit-mute"
      aria-label={silent ? T.unmute : T.mute}
      onClick={() => {
        setMuted(!silent)
        setSilent(!silent)
      }}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor" />
        <path d={silent ? 'M17 9l5 6M22 9l-5 6' : 'M17 8.500q3 3.500 0 7M19.500 6q5 6 0 12'} />
      </svg>
    </button>
  )
}

/** Before a shift: the order, or whose kitchen it is and what they have written. */
export function Brief({ order, before, note, last, pictures, onGo, children }: { order: DishId | null; before: string; note: readonly Sign[]; last: boolean; pictures: Pictures; onGo: () => void; children?: React.ReactNode }) {
  return (
    <Card title={order ? T.dish[order] : T.strange} testid="kitchen-brief">
      {order ? (
        <>
          <Recipe id={order} pictures={pictures} />
          <p>{T.orderHint}</p>
        </>
      ) : (
        <>
          <p>{T.kitchenOf(before, last)}</p>
          <Paper note={note} />
        </>
      )}
      <button type="button" data-testid="kitchen-go" onClick={onGo}>
        {order ? T.begin : T.enter}
      </button>
      {children}
    </Card>
  )
}

/** Over the kitchen during a shift: the recipe for the first, the note and the book for the others. */
export function Head({ order, note, full = true, pictures }: { full?: boolean; order: DishId | null; note: readonly Sign[]; pictures: Pictures }) {
  const [book, setBook] = useState(false)
  if (order)
    return (
      <header className="kit-top">
        <div>
          <b>{T.dish[order]}</b>
          <Recipe id={order} pictures={pictures} small />
        </div>
      </header>
    )
  return (
    <>
      <header className="kit-top">
        <div>
          <b>{T.note}</b>
          <span className="kit-strip">{note.length ? note.map((s) => <Icon key={s} of={s} />) : '–'}</span>
        </div>
        <button type="button" data-testid="kitchen-book" onClick={() => setBook(!book)}>
          {T.book}
        </button>
      </header>
      {book && (
        <Card title={T.bookTitle} testid="kitchen-pages">
          <ul className="kit-pages">
            {menuOf({ full: full || undefined }).map((id) => (
              <li key={id}>
                <b>{T.dish[id]}</b>
                <Recipe id={id} pictures={pictures} small />
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setBook(false)}>
            {T.close} <small>{T.bookHint}</small>
          </button>
        </Card>
      )}
    </>
  )
}

/** Before going away: what it is, and three pictures for the next one. */
export function Leave({ asks, last, options, onDone, children }: { asks: boolean; last: boolean; options: readonly DishId[]; onDone: (note: Sign[], guess?: DishId) => void; children?: React.ReactNode }) {
  const [guess, setGuess] = useState<DishId | null>(null)
  const [note, setNote] = useState<Sign[]>([])
  return (
    <Card title={T.time} testid="kitchen-leave">
      {asks && (
        <>
          <h2>{T.what}</h2>
          <div className="kit-options">
            {options.map((id) => (
              <button key={id} type="button" className="plain" aria-pressed={guess === id} onClick={() => setGuess(id)}>
                {T.dish[id]}
              </button>
            ))}
          </div>
        </>
      )}
      {!last && (
        <>
          <h2>
            {T.leaveNote} <small>{T.leaveHint}</small>
          </h2>
          <div className="kit-signs">
            {SIGNS.map((s) => (
              <button key={s} type="button" className="plain" aria-pressed={note.includes(s)} disabled={!note.includes(s) && note.length >= NOTE} onClick={() => setNote(note.includes(s) ? note.filter((x) => x !== s) : [...note, s])}>
                <Icon of={s} />
                <small>{T.sign[s]}</small>
              </button>
            ))}
          </div>
        </>
      )}
      <button type="button" data-testid="kitchen-next" disabled={asks && !guess} onClick={() => onDone(note, guess ?? undefined)}>
        {last ? T.serve : T.next}
      </button>
      {children}
    </Card>
  )
}

/** `children` are the buttons, or whose turn it is to press them. */
export function Lid({ dish, of, by, guess, children }: { dish: number; of: number; by: string | null; guess?: DishId; children: React.ReactNode }) {
  return (
    <Card testid="kitchen-lid">
      <p className="kit-small">{T.served(dish + 1, of)}</p>
      <h1>{T.thinks(by, guess && T.dish[guess].toLowerCase())}</h1>
      {children}
    </Card>
  )
}
const Stars = ({ n }: { n: number }) => (
  <span className="kit-stars" role="img" aria-label={T.stars(n, 5)}>
    {[0, 1, 2, 3, 4].map((s) => (
      <Star key={s} on={s < n} />
    ))}
  </span>
)
export function Verdict({ result: r, children }: { result: Result; children: React.ReactNode }) {
  return (
    <Card testid="kitchen-verdict">
      <p className="kit-small">{T.ordered}</p>
      <h1>{T.dish[r.order]}</h1>
      <Stars n={r.stars} />
      <blockquote>{r.notes.slice(0, 2).map(T.says).join(' ')}</blockquote>
      {children}
    </Card>
  )
}
/** Over the replay: what was ordered, who is at the stove and what they think it is. */
export function Replay({ order, shifts, turn, slip, names, pictures, onSkip }: { order: DishId; shifts: readonly Shift[]; turn: number; slip: string; names: Names; pictures: Pictures; onSkip: () => void }) {
  const s = shifts[Math.min(turn, shifts.length - 1)]
  return (
    <>
      <header className="kit-top">
        <div>
          <b>{T.dish[order]}</b>
          <Recipe id={order} pictures={pictures} small />
        </div>
        <button type="button" data-testid="kitchen-skip" onClick={onSkip}>
          {T.skip}
        </button>
      </header>
      {slip && (
        <p className="kit-slip" role="status">
          {slip}
        </p>
      )}
      <section className="kit-who" data-testid="kitchen-who">
        <ol>
          {shifts.map((x, n) => (
            <li key={n} className={n === turn ? 'now' : undefined}>
              {called(names, x.cook)}
            </li>
          ))}
        </ol>
        <p>
          <span>
            {s.auto && `${T.auto} `}
            {turn === 0 ? T.knew : T.guess(s.guess && T.dish[s.guess].toLowerCase())}
          </span>
          {s.note.length > 0 && (
            <span className="kit-strip" aria-label={T.note}>
              {s.note.map((x) => (
                <Icon key={x} of={x} />
              ))}
            </span>
          )}
        </p>
      </section>
    </>
  )
}
export interface Line { order: DishId; stars: number; through: boolean }
export function End({ bill, medals = [], children }: { bill: readonly Line[]; medals?: readonly { who: React.ReactNode; medal: Medal }[]; children: React.ReactNode }) {
  const total = bill.reduce((sum, r) => sum + r.stars, 0)
  return (
    <Card title={T.review} testid="kitchen-end">
      <blockquote>{T.reviews[Math.min(4, Math.floor(total / bill.length))]}</blockquote>
      <ul className="kit-bill">
        {bill.map((r, i) => (
          <li key={i}>
            <span>{T.dish[r.order]}</span>
            <Stars n={r.stars} />
          </li>
        ))}
      </ul>
      <p>
        {T.stars(total, bill.length * 5)}. {T.through(bill.filter((r) => r.through).length, bill.length)}.
      </p>
      {medals.length > 0 && (
        <ul className="kit-medals" data-testid="kitchen-medals">
          {medals.map(({ who, medal }, i) => (
            <li key={i}>
              {who}
              <span>
                <b>{T.medal[medal][0]}</b>
                <small>{T.medal[medal][1]}</small>
              </span>
            </li>
          ))}
        </ul>
      )}
      {children}
    </Card>
  )
}
