/** The railway on a carpet. Loaded only when the player opens it. */
import '@fontsource/balsamiq-sans/cyrillic-400.css'
import '@fontsource/balsamiq-sans/cyrillic-700.css'
import '@fontsource/balsamiq-sans/latin-400.css'
import '@fontsource/balsamiq-sans/latin-700.css'
import { useState } from 'react'
import { seeded } from '../../rail/seed'
import { missing, type Ride } from '../../rail/ride'
import { navigate } from '../router'
import './rail.css'
import { LocalRail } from './session'
import { Recipe, Stage } from './Stage'
import { T } from './text'

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
const HASTE = 1.4

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rail-card rail-plank">
      <h1>{title}</h1>
      {children}
    </section>
  )
}

export default function RailApp({ seed }: { seed?: number }) {
  const [game, setGame] = useState<LocalRail | null>(null)
  const [haste, setHaste] = useState(1)
  const [rules, setRules] = useState(false)
  const begin = (pace: number) => {
    setHaste(pace)
    setGame(new LocalRail(seed === undefined ? Math.random : seeded(seed), pace))
  }
  const games = (
    <button type="button" className="plain" onClick={() => navigate('/games')}>
      {T.games}
    </button>
  )
  const card = (r: Ride | null) => {
    if (!r)
      return rules ? (
        <Card title={T.how}>
          <ol>
            {T.rules.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ol>
          <button type="button" onClick={() => setRules(false)}>
            {T.close}
          </button>
        </Card>
      ) : (
        <Card title={T.title}>
          <p>{T.about}</p>
          <Recipe wood={1} iron={1} rail={1} make={1} lack={null} plain />
          <p className="rail-small">{T.recipeAbout}</p>
          <button type="button" data-testid="rail-solo" onClick={() => begin(1)}>
            {T.start}
          </button>
          <button type="button" className="blue" data-testid="rail-fast" onClick={() => begin(HASTE)}>
            {T.fast}
          </button>
          <div className="rail-two">
            <button type="button" className="plain" onClick={() => setRules(true)}>
              {T.how}
            </button>
            {games}
          </div>
        </Card>
      )
    if (r.phase === 'station')
      return (
        <Card title={T.town[r.towns[r.leg]]}>
          <p>{T.offer}</p>
          {r.offer.map((tool, i) => (
            <button type="button" key={tool} className={['', 'blue', 'green'][i]} data-testid="rail-tool" onClick={() => game!.choose(tool)}>
              {T.tool[tool][0]}
              <small>{T.tool[tool][1]}</small>
            </button>
          ))}
        </Card>
      )
    return (
      <Card title={r.phase === 'won' ? T.won : T.lost}>
        <p>{r.phase === 'won' ? T.wonAbout(r.laid, clock(r.t), r.crashes) : T.lostAbout(r.laid, missing(r))}</p>
        <button type="button" data-testid="rail-again" onClick={() => begin(haste)}>
          {T.again}
        </button>
        {games}
      </Card>
    )
  }
  return <Stage game={game}>{card}</Stage>
}
