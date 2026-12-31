/** The broken kitchen. Loaded only when the player opens it. */
import '@fontsource/alegreya-sans/cyrillic-400.css'
import '@fontsource/alegreya-sans/cyrillic-700.css'
import '@fontsource/alegreya-sans/latin-400.css'
import '@fontsource/alegreya-sans/latin-700.css'
import '@fontsource/yeseva-one/cyrillic-400.css'
import '@fontsource/yeseva-one/latin-400.css'
import { useCallback, useMemo, useState } from 'react'
import { NOTE, SIGNS, type Sign } from '../../kitchen/cook'
import { DISH_IDS, dishOf, type DishId, type Food } from '../../kitchen/food'
import { fame, type Result } from '../../kitchen/party'
import { newKitchen, type Done, type Kitchen } from '../../kitchen/stove'
import { seeded } from '../../rail/seed'
import { navigate } from '../router'
import { Icon, Star } from './icons'
import './kitchen.css'
import { LocalKitchen } from './session'
import { isMuted, setMuted, sound } from './sound'
import { Stage, type Pictures, type View } from './Stage'
import { T } from './text'

type Phase =
  | { k: 'start' }
  | { k: 'rules' }
  | { k: 'brief' }
  | { k: 'shift' }
  | { k: 'leave'; acts: Done[]; seconds: number; kitchen: Kitchen; options: DishId[] }
  | { k: 'lid' | 'verdict' | 'replay'; i: number }
  | { k: 'end' }

function Card({ title, testid, children }: { title?: string; testid?: string; children: React.ReactNode }) {
  return (
    <section className="kit-card" data-testid={testid}>
      {title && <h1>{title}</h1>}
      {children}
    </section>
  )
}
/** What goes into a dish, in pictures: a knife marks what is to be cut. */
function Recipe({ id, pictures, small }: { id: DishId; pictures: Pictures; small?: boolean }) {
  const d = dishOf(id)
  const extra = (['water', 'salt', 'sugar'] as const).filter((x) => d[x])
  return (
    <ul className={`kit-recipe${small ? ' small' : ''}`}>
      <li className="vessel">
        <Icon of={d.pot} />
        {!small && <small>{T.pot[d.pot]}</small>}
      </li>
      {(Object.entries(d.need) as [Food, boolean][]).map(([food, cut]) => (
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
const Paper = ({ note }: { note: readonly Sign[] }) =>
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

/** Before going away: what it is, and three pictures for the next one. */
function Leave({ game, options, onDone }: { game: LocalKitchen; options: DishId[]; onDone: (note: Sign[], guess?: DishId) => void }) {
  const [guess, setGuess] = useState<DishId | null>(null)
  const [note, setNote] = useState<Sign[]>([])
  const asks = game.n > 0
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
      {!game.last && (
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
        {game.last ? T.serve : T.next}
      </button>
    </Card>
  )
}

export function KitchenApp({ seed }: { seed?: number }) {
  const [game, setGame] = useState<LocalKitchen | null>(null)
  const [phase, setPhase] = useState<Phase>({ k: 'start' })
  const [results, setResults] = useState<Result[]>([])
  const [pictures, setPictures] = useState<Pictures>({})
  const [book, setBook] = useState(false)
  const [silent, setSilent] = useState(isMuted)
  const [turn, setTurn] = useState(0)
  const [slip, setSlip] = useState('')

  const begin = () => {
    setGame(new LocalKitchen(seed === undefined ? Math.random : seeded(seed)))
    setResults([])
    setPhase({ k: 'brief' })
    sound.door()
  }
  const leave = (g: LocalKitchen, p: Phase & { k: 'leave' }, note: Sign[], guess?: DishId) => {
    g.end(p.acts, p.seconds, note, guess)
    sound.door()
    if (g.n < g.party.shifts) return setPhase({ k: 'brief' })
    setResults(g.results())
    sound.bell()
    setPhase({ k: 'lid', i: 0 })
  }
  const show = useCallback((i: number) => setPhase({ k: 'verdict', i }), [])

  const view = useMemo((): View => {
    switch (phase.k) {
      case 'start':
      case 'rules':
        return { k: 'still', kitchen: newKitchen() }
      case 'brief':
        return { k: 'still', kitchen: game!.kitchen() }
      case 'shift':
        return {
          k: 'shift', kitchen: game!.kitchen(), seconds: game!.seconds, ...(game!.order ? { teach: dishOf(game!.order).pot } : {}),
          onEnd: (acts, seconds, kitchen) => {
            setBook(false)
            sound.bell()
            setPhase({ k: 'leave', acts, seconds, kitchen, options: game!.n ? game!.options(kitchen) : [] })
          },
        }
      case 'leave':
        return { k: 'still', kitchen: phase.kitchen }
      case 'lid':
      case 'verdict': {
        const r = results[phase.i]
        return { k: 'plate', vessel: r.kitchen[r.pot], open: phase.k === 'verdict' }
      }
      case 'replay':
        return {
          k: 'replay', result: results[phase.i],
          onShift: (n) => (setTurn(n), setSlip('')),
          onSlip: setSlip,
          onEnd: () => show(phase.i),
        }
      case 'end':
        return { k: 'still', kitchen: newKitchen() }
    }
  }, [phase, game, results, show])

  const over = () => {
    switch (phase.k) {
      case 'start':
        return (
          <Card title={T.title} testid="kitchen-start">
            <p>{T.about}</p>
            <button type="button" data-testid="kitchen-alone" onClick={begin}>
              {T.start}
              <small>{T.aloneHint}</small>
            </button>
            <div className="kit-two">
              <button type="button" className="plain" onClick={() => setPhase({ k: 'rules' })}>
                {T.how}
              </button>
              <button type="button" className="plain" onClick={() => navigate('/games')}>
                {T.games}
              </button>
            </div>
          </Card>
        )
      case 'rules':
        return (
          <Card title={T.how}>
            <ol>
              {T.rules.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ol>
            <button type="button" onClick={() => setPhase({ k: 'start' })}>
              {T.close}
            </button>
          </Card>
        )
      case 'brief': {
        const g = game!
        return (
          <Card title={g.order ? T.dish[g.order] : T.whose[g.dish]} testid="kitchen-brief">
            {g.order ? (
              <>
                <Recipe id={g.order} pictures={pictures} />
                <p>{T.orderHint}</p>
              </>
            ) : (
              <>
                <p>{T.kitchenOf(g.before, g.last)}</p>
                <Paper note={g.note} />
              </>
            )}
            <button type="button" data-testid="kitchen-go" onClick={() => setPhase({ k: 'shift' })}>
              {g.order ? T.begin : T.enter}
            </button>
          </Card>
        )
      }
      case 'shift': {
        const g = game!
        return (
          <>
            <header className="kit-top">
              {g.order ? (
                <div>
                  <b>{T.dish[g.order]}</b>
                  <Recipe id={g.order} pictures={pictures} small />
                </div>
              ) : (
                <>
                  <div>
                    <b>{T.note}</b>
                    <span className="kit-strip">{g.note.length ? g.note.map((s) => <Icon key={s} of={s} />) : '–'}</span>
                  </div>
                  <button type="button" data-testid="kitchen-book" onClick={() => setBook(!book)}>
                    {T.book}
                  </button>
                </>
              )}
            </header>
            {book && (
              <Card title={T.bookTitle} testid="kitchen-pages">
                <ul className="kit-pages">
                  {DISH_IDS.map((id) => (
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
      case 'leave':
        return <Leave key={game!.n} game={game!} options={phase.options} onDone={(note, guess) => leave(game!, phase, note, guess)} />
      case 'lid': {
        const r = results[phase.i]
        const last = r.shifts[r.shifts.length - 1]
        return (
          <Card testid="kitchen-lid">
            <p className="kit-small">{T.served(phase.i + 1, results.length)}</p>
            <h1>{T.thinks(T.cooks[last.cook], T.dish[last.guess!].toLowerCase())}</h1>
            <button
              type="button"
              data-testid="kitchen-open"
              onClick={() => {
                sound.lid()
                for (let s = 0; s < r.stars; s++) setTimeout(() => sound.star(s), 700 + s * 170)
                show(phase.i)
              }}
            >
              {T.open}
            </button>
          </Card>
        )
      }
      case 'verdict': {
        const { i } = phase
        const r = results[i]
        const ends = i === results.length - 1
        return (
          <Card testid="kitchen-verdict">
            <p className="kit-small">{T.ordered}</p>
            <h1>{T.dish[r.order]}</h1>
            <p className="kit-stars" role="img" aria-label={T.stars(r.stars, 5)}>
              {[0, 1, 2, 3, 4].map((s) => (
                <Star key={s} on={s < r.stars} />
              ))}
            </p>
            <blockquote>{r.notes.slice(0, 2).map(T.says).join(' ')}</blockquote>
            <button type="button" className="blue" data-testid="kitchen-replay" onClick={() => setPhase({ k: 'replay', i })}>
              {T.how2}
            </button>
            <button type="button" data-testid="kitchen-further" onClick={() => setPhase(ends ? { k: 'end' } : { k: 'lid', i: i + 1 })}>
              {ends ? T.finish : T.nextDish}
            </button>
          </Card>
        )
      }
      case 'replay': {
        const r = results[phase.i]
        const s = r.shifts[Math.min(turn, r.shifts.length - 1)]
        return (
          <>
            <header className="kit-top">
              <div>
                <b>{T.dish[r.order]}</b>
                <Recipe id={r.order} pictures={pictures} small />
              </div>
              <button type="button" onClick={() => show(phase.i)}>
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
                {r.shifts.map((x, n) => (
                  <li key={n} className={n === turn ? 'now' : undefined}>
                    {T.cooks[x.cook]}
                  </li>
                ))}
              </ol>
              <p>
                {s.guess ? T.guess(T.dish[s.guess].toLowerCase()) : T.knew}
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
      case 'end': {
        const total = results.reduce((sum, r) => sum + r.stars, 0)
        return (
          <Card title={T.review} testid="kitchen-end">
            <blockquote>{T.reviews[Math.min(4, Math.floor(fame(results) * 5))]}</blockquote>
            <ul className="kit-bill">
              {results.map((r, i) => (
                <li key={i}>
                  <span>{T.dish[r.order]}</span>
                  <span className="kit-stars" role="img" aria-label={T.stars(r.stars, 5)}>
                    {[0, 1, 2, 3, 4].map((s) => (
                      <Star key={s} on={s < r.stars} />
                    ))}
                  </span>
                </li>
              ))}
            </ul>
            <p>
              {T.stars(total, results.length * 5)}. {T.through(results.filter((r) => r.shifts[r.shifts.length - 1].guess === r.order).length, results.length)}.
            </p>
            <button type="button" data-testid="kitchen-again" onClick={begin}>
              {T.again}
            </button>
            <button type="button" className="plain" onClick={() => setPhase({ k: 'start' })}>
              {T.close}
            </button>
          </Card>
        )
      }
    }
  }
  return (
    <Stage view={view} onPictures={setPictures}>
      {over()}
      {phase.k !== 'shift' && phase.k !== 'replay' && (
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
      )}
    </Stage>
  )
}
export default KitchenApp
