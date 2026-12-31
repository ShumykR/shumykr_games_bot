/** The crowd at the fair. Loaded only when the player opens it. One picture lies under all its screens. */
import '@fontsource/unbounded/cyrillic-700.css'
import '@fontsource/unbounded/latin-700.css'
import '@fontsource/nunito-sans/cyrillic-600.css'
import '@fontsource/nunito-sans/cyrillic-800.css'
import '@fontsource/nunito-sans/latin-600.css'
import '@fontsource/nunito-sans/latin-800.css'
import { useCallback, useEffect, useRef, useState } from 'react'
import { REACH, STAND_S, type Errand, type FairEvent } from '../../crowd/fair'
import { apart, LONG, placeOf, whereIs, WIDE, type PlaceId, type Point } from '../../crowd/field'
import { navigate } from '../router'
import { read, write } from '../storage'
import './crowd.css'
import { FairScene, lots, TRACES, type Picture } from './scene'
import { LocalCrowd, ME, QuietFair, RIVALS, traceOf, type Result } from './session'
import { isMuted, setMuted, sound } from './sound'
import { T } from './text'

type Phase = 'start' | 'play' | 'over'
/** How long the last picture of a round stays before the points come. */
const LAST_LOOK_S = 1.6
const TWICE_MS = 330
const nameOf = (seat: number) => (seat === ME ? T.you : RIVALS[seat - 1])

/** What the buttons and the list show; the picture is drawn past React. */
interface Shown {
  errands: Errand[]
  time: string
  here: number
  wait: number
}

export default function CrowdApp({ seed, seconds }: { seed: number | null; seconds: number | null }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const pointer = useRef<HTMLDivElement>(null)
  const scene = useRef<FairScene | null>(null)
  const crowd = useRef<LocalCrowd | null>(null)
  const eyes = useRef({ pan: [0, 0] as Point, pick: null as number | null, aims: false, tap: null as Picture['tap'], bell: null as Picture['bell'], ended: 0 })
  const [phase, setPhase] = useState<Phase>('start')
  const [shown, setShown] = useState<Shown | null>(null)
  const [aims, setAims] = useState(false)
  const [pick, setPick] = useState<number | null>(null)
  const [away, setAway] = useState(false)
  const [banner, setBanner] = useState('')
  const [results, setResults] = useState<Result[] | null>(null)
  const [rules, setRules] = useState(false)
  const [silent, setSilent] = useState(isMuted)
  const [flat, setFlat] = useState(false)

  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const say = useCallback((text: string, ms = 2600) => {
    setBanner(text)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setBanner(''), ms)
  }, [])
  const aim = useCallback((on: boolean, guest: number | null = null) => {
    Object.assign(eyes.current, { aims: on, pick: guest })
    setAims(on)
    setPick(guest)
  }, [])

  /** Tells the player what has happened: in words and in sound. */
  const hear = useCallback(
    (e: FairEvent, c: LocalCrowd) => {
      const { view } = c
      switch (e.k) {
        case 'bell':
          eyes.current.bell = { place: e.place, age: 0 }
          sound.bell()
          return say(T.rang(T.bell[e.place]))
        case 'rain':
          sound.rain()
          return say(T.rain)
        case 'dry':
          return say(T.dry, 1600)
        case 'last':
          return view.me.end ? undefined : say(T.last, 4000)
        case 'left':
          return e.guest === view.me.guest ? undefined : say(T.someoneLeft)
        case 'out':
          scene.current?.burst(whereIs(view.guests[e.guest].leg, e.t).p)
          if (e.seat === ME) return
          sound.found()
          return say(T.outBy(nameOf(e.seat)), 3200)
        case 'miss':
          scene.current?.burst(whereIs(view.guests[e.guest].leg, e.t).p)
          sound.wrong()
          return say(e.by === view.me.guest ? T.wrong : T.someWrong, 3600)
      }
    },
    [say],
  )

  useEffect(() => {
    let picture: FairScene
    try {
      picture = scene.current = new FairScene(canvas.current!)
    } catch {
      return setFlat(true)
    }
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    const fit = new ResizeObserver(() => picture.resize(canvas.current!.clientWidth, canvas.current!.clientHeight))
    fit.observe(canvas.current!)
    const quiet = new QuietFair()
    let before = performance.now()
    let text = ''
    let tune = 0
    let done = 0
    let request = 0
    const frame = (now: number) => {
      request = requestAnimationFrame(frame)
      const took = Math.max(0, (now - before) / 1000)
      before = now
      const c = crowd.current
      const eye = eyes.current
      if (eye.tap && (eye.tap.age += took) > 1) eye.tap = null
      if (eye.bell && (eye.bell.age += took) > 3) eye.bell = null
      if (!c) {
        done = 0
        quiet.advance(took)
        picture.draw({ guests: quiet.view.guests, t: quiet.now, me: null, arrow: false, pick: null, pan: [0, 0], work: 0, bell: null, wet: false, tap: null, traces: null }, took, calm)
        pointer.current!.hidden = true
        return
      }
      c.advance(took)
      const { view } = c
      const over = view.over
      if (!over || !eye.ended) c.heard().forEach((e) => (over && e.t > (view.guests[view.me.guest].gone ?? Infinity) ? undefined : hear(e, c)))
      const finished = view.me.errands.filter((e) => e.done).length
      if (finished !== done) {
        if (finished > done) {
          sound.done()
          say(finished === view.me.errands.length ? T.allDone : T.done, 2200)
        }
        done = finished
      }
      if (over) {
        if (!eye.ended) {
          eye.ended = now
          aim(false)
          eye.pan = [0, 0]
          say(T.ending[view.me.end ?? 'late'], 3000)
          view.me.end === 'left' ? sound.win() : sound.lose()
          if (view.me.end === 'out') picture.burst(whereIs(view.guests[view.me.guest].leg, view.guests[view.me.guest].gone!).p)
          const all = c.results()
          setTimeout(() => crowd.current === c && (setResults(all), setPhase('over')), calm ? 300 : LAST_LOOK_S * 1000)
        }
      } else if ((tune -= took) < 0) {
        tune = 2.4
        const music = placeOf('music')
        const far = apart(whereIs(view.guests[view.me.guest].leg, c.now).p, [music.x, music.y])
        if (far < 30) sound.fiddle(1 - far / 30)
      }
      if (eye.pick !== null && view.guests[eye.pick].gone !== undefined) aim(true)
      // The lines grow as the players have walked them.
      const grown = over ? Math.min(1, Math.max(0, (now - eye.ended) / 1000 - LAST_LOOK_S) / 3) : 0
      const traces = over && now - eye.ended > LAST_LOOK_S * 1000 ? lines(c, calm ? 1 : grown) : null
      picture.draw(
        {
          guests: view.guests, t: c.now, me: traces ? null : view.me.guest, arrow: !over, pick: eye.pick, pan: eye.pan,
          work: view.me.since === null ? 0 : Math.min(1, (c.now - view.me.since) / STAND_S), bell: over ? null : eye.bell, wet: view.wet && !traces, tap: eye.tap, traces,
        },
        took,
        calm,
      )
      point(picture, canvas.current!, pointer.current!, over ? null : (eye.bell?.place ?? null))
      const left = Math.max(0, Math.ceil(view.closes - c.now))
      const next: Shown = { errands: view.me.errands, time: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, here: view.here, wait: Math.max(0, Math.ceil(view.me.rest - c.now)) }
      const said = JSON.stringify(next)
      if (said !== text) setShown(next)
      text = said
    }
    request = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(request)
      clearTimeout(timer.current)
      fit.disconnect()
      picture.dispose()
      scene.current = null
    }
  }, [aim, hear, say])

  const begin = (night: boolean) => {
    write('crowd.night', night ? '1' : null)
    scene.current?.evening(night)
    crowd.current = new LocalCrowd(seed === null ? Math.random : lots(seed + 1), seconds ?? undefined)
    Object.assign(eyes.current, { pan: [0, 0], tap: null, bell: null, ended: 0 })
    aim(false)
    setAway(false)
    setResults(null)
    setRules(false)
    setPhase('play')
    sound.open()
    say(T.start, 3000)
  }

  const grip = useRef<{ id: number; x: number; y: number; pan: Point; pulls: boolean } | null>(null)
  const last = useRef(0)
  const at = (e: React.PointerEvent): Point => {
    const box = canvas.current!.getBoundingClientRect()
    return [e.clientX - box.left, e.clientY - box.top]
  }
  const down = (e: React.PointerEvent) => {
    if (phase !== 'play' || grip.current) return
    const [x, y] = at(e)
    grip.current = { id: e.pointerId, x, y, pan: eyes.current.pan, pulls: false }
    canvas.current!.setPointerCapture(e.pointerId)
  }
  const move = (e: React.PointerEvent) => {
    const g = grip.current
    const c = crowd.current
    if (!g || g.id !== e.pointerId || !c || c.view.over) return
    const [x, y] = at(e)
    if (!g.pulls && Math.hypot(x - g.x, y - g.y) < 12) return
    if (!g.pulls) setAway(true)
    g.pulls = true
    const own = whereIs(c.view.guests[c.view.me.guest].leg, c.now).p
    // As far as the paper goes under the finger.
    const per = 38 / canvas.current!.clientWidth
    const within = (v: number, most: number, from: number) => Math.max(-most - from, Math.min(most - from, v))
    eyes.current.pan = [within(g.pan[0] - (x - g.x) * per, WIDE / 2, own[0]), within(g.pan[1] - (y - g.y) * per * 1.3, LONG / 2, own[1])]
  }
  const up = (e: React.PointerEvent) => {
    const g = grip.current
    const c = crowd.current
    if (g?.id !== e.pointerId) return
    grip.current = null
    if (g.pulls || !c || c.view.over || !scene.current) return
    const [x, y] = at(e)
    if (eyes.current.aims) {
      const guest = scene.current.guestAt(x, y, { guests: c.view.guests, t: c.now, me: c.view.me.guest })
      const near = guest !== null && apart(whereIs(c.view.guests[guest].leg, c.now).p, whereIs(c.view.guests[c.view.me.guest].leg, c.now).p) <= REACH
      if (guest !== null && !near) say(T.far, 1800)
      return aim(true, near ? guest : null)
    }
    const to = scene.current.ground(x, y)
    if (!to) return
    const now = performance.now()
    c.go(to, now - last.current < TWICE_MS)
    last.current = now
    eyes.current.tap = { at: to, age: 0 }
  }
  const press = () => {
    const c = crowd.current
    if (!c || c.view.over) return
    if (!aims) {
      aim(true)
      return say(T.pick, 2000)
    }
    const guest = pick
    // The person may have walked away meanwhile.
    if (guest !== null && !c.expose(guest)) say(T.far, 1800)
    aim(false)
  }
  const home = () => {
    eyes.current.pan = [0, 0]
    setAway(false)
  }

  const all = shown?.errands.every((e) => e.done)
  const mine = results?.find((r) => r.seat === ME)
  return (
    <main className={`crowd crowd-${phase}`} data-testid={`crowd-${phase}`}>
      <div className="crowd-fair">
        <canvas ref={canvas} aria-label={T.title} data-testid="crowd-canvas" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => (grip.current = null)} />
        <div className="crowd-bell" ref={pointer} hidden>
          <svg viewBox="0 0 48 48" aria-hidden="true">
            <path d="M4 12h24l16 12-16 12H4z" />
          </svg>
        </div>
        {phase === 'play' && shown && (
          <div className="crowd-top">
            <b data-testid="crowd-time">{shown.time}</b>
            <span>{T.here(shown.here)}</span>
          </div>
        )}
        <p className="crowd-say" role="status">
          {banner && phase === 'play' && <span>{banner}</span>}
        </p>
        <button type="button" className="crowd-mute" aria-label={silent ? T.unmute : T.mute} onClick={() => (setMuted(!silent), setSilent(!silent))}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 9v6h4l6 5V4L7 9z" fill="currentColor" />
            <path d={silent ? 'M16 9l6 6M22 9l-6 6' : 'M16 8q4 4 0 8M19 5q6 7 0 14'} fill="none" stroke="currentColor" strokeWidth="2.4" />
          </svg>
        </button>
        {away && phase === 'play' && (
          <button type="button" className="crowd-home" onClick={home}>
            {T.toMe}
          </button>
        )}
        {flat && <p className="crowd-flat">{T.flat}</p>}
      </div>

      {phase === 'play' && shown && (
        <section className="crowd-panel">
          <ul data-testid="crowd-errands">
            {shown.errands.map((e) => (
              <li key={e.place} className={e.done ? 'done' : undefined}>
                {T.errand[e.place]}
              </li>
            ))}
            {all && <li className="gate">{T.toGate}</li>}
          </ul>
          <button type="button" data-testid="crowd-look" className={aims && pick === null ? 'quiet' : undefined} disabled={!aims && shown.wait > 0} onClick={press}>
            {aims ? (pick === null ? T.cancel : T.expose) : shown.wait > 0 ? T.wait(shown.wait) : T.look}
          </button>
        </section>
      )}

      {phase === 'start' && (
        <section className="crowd-card">
          <h1>{T.title}</h1>
          {rules ? (
            <>
              <ol>
                {T.rules.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ol>
              <button type="button" onClick={() => setRules(false)}>
                {T.close}
              </button>
            </>
          ) : (
            <>
              <p>{T.about}</p>
              <div className="crowd-two">
                <button type="button" data-testid="crowd-day" disabled={flat} onClick={() => begin(false)}>
                  {T.day}
                </button>
                <button type="button" data-testid="crowd-night" className="quiet" disabled={flat} onClick={() => begin(true)}>
                  {T.evening}
                </button>
              </div>
              <div className="crowd-two">
                <button type="button" className="plain" onClick={() => setRules(true)}>
                  {T.how}
                </button>
                <button type="button" className="plain" onClick={() => navigate('/games')}>
                  {T.games}
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {phase === 'over' && results && mine && (
        <section className="crowd-card">
          <h1>{T.ending[mine.end ?? 'late']}</h1>
          <ol className="crowd-table" data-testid="crowd-results">
            {results.map((r) => (
              <li key={r.seat}>
                <i style={{ background: TRACES[r.seat] }} />
                <span>
                  <b>{nameOf(r.seat)}</b>
                  {(r.seat === ME ? T.yourLine : T.line)(r.errands, r.end, r.first, r.found.map(nameOf))}
                </span>
                <strong>{T.points(r.points)}</strong>
              </li>
            ))}
          </ol>
          <p className="crowd-note">{T.mistakes(results.reduce((n, r) => n + r.missed, 0), results.reduce((n, r) => n + r.missed + r.found.length, 0))}</p>
          <div className="crowd-two">
            <button type="button" data-testid="crowd-again" onClick={() => begin(read('crowd.night') === '1')}>
              {T.again}
            </button>
            <button type="button" className="plain" onClick={() => navigate('/games')}>
              {T.games}
            </button>
          </div>
        </section>
      )}
    </main>
  )
}

/** How each player has walked, up to a part of the round. */
const lines = (c: LocalCrowd, part: number): Picture['traces'] =>
  c
    .results()
    .sort((a, b) => a.seat - b.seat)
    .map((r) => ({ line: traceOf(r.walks, Math.min(r.until, c.now * part), whereIs), color: TRACES[r.seat], name: nameOf(r.seat) }))

/** An arrow at the edge towards a bell that is out of sight. */
function point(scene: FairScene, canvas: HTMLCanvasElement, arrow: HTMLElement, place: PlaceId | null): void {
  const { clientWidth: w, clientHeight: h } = canvas
  const to = place && placeOf(place)
  const [x, y] = to ? scene.onScreen([to.x, to.y], 9) : [w / 2, h / 2]
  arrow.hidden = x > 10 && x < w - 10 && y > 10 && y < h - 10
  if (arrow.hidden) return
  const a = Math.atan2(y - h / 2, x - w / 2)
  const far = Math.min((w / 2 - 34) / Math.abs(Math.cos(a) || 1e-6), (h / 2 - 70) / Math.abs(Math.sin(a) || 1e-6))
  arrow.style.transform = `translate(${w / 2 + Math.cos(a) * far - 24}px, ${h / 2 + Math.sin(a) * far - 24}px) rotate(${a}rad)`
}
