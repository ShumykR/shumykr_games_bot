/** The carpet on the screen, and a ride played on it. One picture lies under all the screens of the game. */
import { useEffect, useRef, useState } from 'react'
import { capOf, missing, openEnds, plannedEnd, type Load, type Ride, type RideEvent, type Stock } from '../../rail/ride'
import { hint, hurries, lacks } from './hint'
import { Icon } from './Icon'
import { RailScene } from './scene'
import { LocalRail, type Game } from './session'
import { buzz, isMuted, setMuted, sound } from './sound'
import { T } from './text'

/** How long the last picture of a leg stays before the card comes. */
const LAST_LOOK_S = 1.7

/** What the panels show; the picture is drawn past React. */
interface Shown {
  phase: Ride['phase']
  to: string
  left: string
  wood: number
  iron: number
  rail: number
  make: number
  lack: ReturnType<typeof lacks>
  hand: Load | null
  n: number
  cap: number
  hot: boolean
  /** In the wagon; null on the short road, which has none. */
  parcels: number | null
  hint: string
}
const shownOf = (r: Ride, me: number, rests = false): Shown => ({
  phase: r.phase,
  to: T.to[r.towns[r.leg]],
  left: r.linked ? T.linked : T.left(missing(r)),
  ...r.stock,
  make: Math.round(r.make * 12) / 12,
  lack: r.linked ? null : lacks(r),
  hand: r.units[me]?.hand ?? null,
  n: r.units[me]?.n ?? 0,
  cap: r.units[me]?.hand === 'parcel' ? 1 : capOf(r),
  parcels: r.full ? (r.parcels ?? 0) : null,
  hot: hurries(r) || r.down !== null,
  hint: rests ? T.hint.rest : hint(r, me),
})

/** The recipe of a rail, with what lies in the wagon: one glance tells what to bring. */
export function Recipe({ wood, iron, rail, make, lack, plain }: Pick<Shown, 'wood' | 'iron' | 'rail' | 'make' | 'lack'> & { plain?: boolean }) {
  const slot = (load: Stock, n: number, lacking: boolean) => (
    <span className={`rail-slot${lacking ? ' lacks' : ''}`} data-load={load}>
      <Icon of={load} />
      <b>{plain ? 1 : n}</b>
      <small>{T[load]}</small>
    </span>
  )
  return (
    <div className="rail-recipe" role="img" aria-label={plain ? T.recipe : `${T.wood} ${wood}, ${T.iron} ${iron}, ${T.rail} ${rail}`}>
      {slot('wood', wood, !plain && (lack === 'wood' || lack === 'both'))}
      <i>+</i>
      {slot('iron', iron, !plain && (lack === 'iron' || lack === 'both'))}
      <i>=</i>
      <span className="rail-slot made" data-load="rail" style={{ '--make': make } as React.CSSProperties}>
        <Icon of="rail" />
        <b>{plain ? 1 : rail}</b>
        <small>{T.rail}</small>
      </span>
    </div>
  )
}

/** `children`: what lies over the carpet while nobody plays: before a ride, at a station and after the end. */
export function Stage({ game, children }: { game: Game | null; children: (ride: Ride | null) => React.ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<RailScene | null>(null)
  const played = useRef<Game | null>(null)
  const [shown, setShown] = useState<Shown | null>(null)
  /** The card of a station or of the end is up. */
  const [stands, setStands] = useState(false)
  const [note, setNote] = useState('')
  const [silent, setSilent] = useState(isMuted)
  const [flat, setFlat] = useState(false)

  useEffect(() => {
    // Once the screen is left, the last frame may still come.
    const field = canvas.current!
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    let picture: RailScene
    try {
      picture = scene.current = new RailScene(field, calm)
    } catch {
      return setFlat(true)
    }
    const fit = new ResizeObserver(() => picture.resize(field.clientWidth, field.clientHeight))
    fit.observe(field)
    const quiet = new LocalRail()
    let drawn: Game | null = null
    let named = ''
    let before = performance.now()
    let text = ''
    let [stood, told, strokes, alarm, clack] = [0, 0, 0, 0, 0]
    let crew: { name: string | null; led: boolean }[] = []
    let request = 0

    const hear = (e: RideEvent, g: Game) => {
      picture.tell(e, g.ride, g.now)
      switch (e.k) {
        case 'fell':
          return sound.fell()
        case 'drop':
          if (e.load === 'parcel') {
            sound.bell()
            told = 3
            return setNote(T.delivered)
          }
          return sound.drop()
        case 'munch':
          return sound.munch()
        case 'roar':
          buzz([60, 40, 60, 40, 60])
          return sound.roar()
        case 'hum':
        case 'baa':
        case 'fled':
        case 'flick':
        case 'light':
          sound[e.k]()
          told = 3.5
          return setNote(T.visit[e.k])
        case 'swept':
        case 'lost':
          sound.no()
          told = 3.5
          return setNote(e.k === 'swept' ? T.swept(e.n) : T.fellOut)
        case 'got':
          return sound.got()
        case 'made':
          return sound.made()
        case 'lay':
        case 'bridge':
          buzz(12)
          return sound.lay()
        case 'lift':
        case 'take':
        case 'pick':
          return sound.lift()
        case 'moo':
          return sound.moo()
        case 'meow':
          return sound.meow()
        case 'purr':
          return sound.purr()
        case 'link':
          return sound.bell()
        case 'off':
          return sound.whistle()
        case 'home':
          return sound.win()
        case 'crash':
          buzz([120, 60, 200])
          return sound.crash()
        case 'raised':
          sound.bell()
          told = 3.5
          return setNote(T.raised)
        case 'no':
          if (e.seat !== g.me) return
          sound.no()
          told = 3
          setNote(T.no[e.why])
      }
    }
    const frame = (at: number) => {
      request = requestAnimationFrame(frame)
      const took = Math.max(0, (at - before) / 1000)
      before = at
      const g: Game = played.current ?? quiet
      const r = g.ride
      if (g !== drawn) {
        drawn = g
        named = ''
        picture.restart()
        stood = 0
        crew = []
      }
      if (g !== quiet) g.advance(took)
      const events = g.heard()
      picture.draw(r, g.now, g.me, Math.min(0.1, took), g === quiet, g.names)
      if (named !== `${r.leg}`) {
        named = `${r.leg}`
        picture.name(r, T.town[r.towns[r.leg]])
      }
      if (g === quiet) return
      events.forEach((e) => hear(e, g))
      // Who has gone and who is back: else nobody knows why a friend works without a word.
      const names = g.names ?? []
      const next = names.map((name, i) => ({ name, led: !!r.units[i]?.bot }))
      if (crew.length)
        next.forEach(({ name, led }, i) => {
          if (!name || i === g.me) return
          const was = crew[i]
          const news = was?.name !== name ? T.joined(name) : was.led === led ? null : led ? T.led(name) : T.returned(name)
          if (!news) return
          led ? sound.no() : sound.bell()
          told = 4
          setNote(news)
        })
      crew = next
      if (told > 0 && (told -= took) <= 0) setNote('')
      if (r.phase === 'ride') {
        if (stood) setStands(false)
        stood = 0
      } else if (stood < LAST_LOOK_S && (stood += took) >= LAST_LOOK_S) setStands(true)
      const mine = r.units[g.me]
      if (mine?.works && mine.jobs[0]?.k === 'cut') {
        if ((strokes += took) > 0.25) {
          strokes = 0
          const { x, y } = mine.jobs[0]
          if (r.cells[`${x},${y}`] === 'tree') sound.chop()
          else sound.pick()
        }
      } else strokes = 0.2
      if (hurries(r)) {
        if ((alarm -= took) < 0) {
          alarm = 0.9
          sound.alarm()
          buzz(40)
        }
      } else if (r.phase === 'ride' && r.down === null && r.t > r.waits && (clack -= took) < 0) {
        clack = r.linked ? 0.16 : 1.1
        sound.clack()
      }
      const now = shownOf(r, g.me, g.rests)
      const id = JSON.stringify(now)
      if (id !== text) {
        text = id
        setShown(now)
      }
    }
    request = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(request)
      fit.disconnect()
      picture.dispose()
      scene.current = null
    }
  }, [])

  useEffect(() => {
    played.current = game
    // For looking at a ride while the game is being made.
    if (import.meta.env.DEV) Object.assign(window, { rail: { game, scene } })
    setStands(false)
    setNote('')
    setShown(game && shownOf(game.ride, game.me, game.rests))
  }, [game])

  // A touch gives a job; a finger drawn from the end of the track lays rails.
  const finger = useRef<{ id: number; last: readonly [number, number]; draws: boolean; ends: boolean } | null>(null)
  const down = (e: React.PointerEvent) => {
    const at = scene.current?.at(e.clientX, e.clientY)
    if (!game || !at || game.ride.phase !== 'ride') return
    e.currentTarget.setPointerCapture(e.pointerId)
    const draws = game.draw(...at)
    const end = plannedEnd(game.ride, game.me)
    const ends = !draws && Math.round(at[0]) === end[0] && Math.round(at[1]) === end[1] && openEnds(game.ride, game.me).length > 0
    if (!draws && !ends) game.touch(...at)
    finger.current = { id: e.pointerId, last: at, draws, ends }
  }
  const move = (e: React.PointerEvent) => {
    const f = finger.current
    if (!game || !f || f.id !== e.pointerId || !(f.draws || f.ends)) return
    const at = scene.current?.at(e.clientX, e.clientY)
    if (!at) return
    // A quick finger skips cells: go over all that lie between.
    const n = Math.ceil(Math.hypot(at[0] - f.last[0], at[1] - f.last[1]) / 0.3)
    for (let i = 1; i <= n; i++) if (game.draw(f.last[0] + ((at[0] - f.last[0]) * i) / n, f.last[1] + ((at[1] - f.last[1]) * i) / n)) Object.assign(f, { draws: true, ends: false })
    f.last = at
  }
  const up = (e: React.PointerEvent) => {
    const f = finger.current
    finger.current = null
    // Only pressed, not drawn: that is a touch of the last rail.
    if (game && f?.ends && e.type === 'pointerup') game.touch(...f.last)
  }

  const plays = !!game && !stands
  return (
    <main className={`rail ${plays ? 'rail-plays' : 'rail-rests'}`} data-testid={!game ? 'rail-start' : stands ? `rail-${game.ride.phase}` : 'rail-ride'}>
      <canvas ref={canvas} data-testid="rail-canvas" aria-label={T.title} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
      {flat && <p className="rail-flat">{T.noPicture}</p>}
      {plays && shown && (
        <>
          <header className="rail-top rail-plank">
            <p>
              <b>{shown.to}</b>
              {shown.parcels !== null && (
                <span className="rail-parcels" role="img" aria-label={T.parcels(shown.parcels)}>
                  <Icon of="parcel" />
                  {shown.parcels}
                </span>
              )}
              <span data-testid="rail-left">{shown.left}</span>
            </p>
            <Recipe {...shown} />
          </header>
          <footer className={`rail-foot rail-plank${shown.hot ? ' hot' : ''}`}>
            <span className={`rail-hand${shown.cap > 3 ? ' big' : ''}`} role="img" aria-label={`${T.hands}: ${shown.hand ? `${T[shown.hand]} ${shown.n}` : 0}`} data-testid="rail-hand">
              {game.me >= 0 && Array.from({ length: shown.cap }, (_, i) => (
                // The free places show what they are for: only more of the same fits in.
                <span key={i} className={i < shown.n ? undefined : 'free'}>{shown.hand && <Icon of={shown.hand} />}</span>
              ))}
            </span>
            <p aria-live="polite" data-testid="rail-hint">
              {note || shown.hint}
            </p>
          </footer>
        </>
      )}
      <button
        type="button"
        className="rail-mute"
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
      {!plays && children(game?.ride ?? null)}
    </main>
  )
}
