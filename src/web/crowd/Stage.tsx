/** The fair on the screen, and a round played on it. One picture lies under all the screens of the game. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { REACH, STAND_S, type Errand, type FairEvent, type FairView } from '../../crowd/fair'
import { apart, LONG, placeOf, PLACES, whereIs, WIDE, type PlaceId, type Point } from '../../crowd/field'
import { C, FairScene, TRACES, type Picture } from './scene'
import { QuietFair, traceOf, type Game } from './session'
import { isMuted, setMuted, sound } from './sound'
import { T } from './text'

/** How long the last picture of a round stays before the points come. */
const LAST_LOOK_S = 1.6
const TWICE_MS = 330
/** So near to a place a tap means it. */
const AT_PLACE = 5

/** What the buttons and the list show; the picture is drawn past React. */
interface Shown {
  errands: Errand[]
  time: string
  here: number
  wait: number
  end: FairView['me']['end']
}

/** `children`: what lies over the fair while nobody plays, or once the round is over. A function, because a round ends without a word to whoever began it. */
export function Stage({ game, night = false, title, children }: { game: Game | null; night?: boolean; title?: string; children: () => React.ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const pointer = useRef<HTMLDivElement>(null)
  const scene = useRef<FairScene | null>(null)
  const crowd = useRef<Game | null>(null)
  const eyes = useRef({ pan: [0, 0] as Point, pick: null as number | null, aims: false, tap: null as Picture['tap'], bell: null as Picture['bell'], ended: 0 })
  /** The round whose points are shown. */
  const [ended, setEnded] = useState<Game | null>(null)
  const phase = !game ? 'start' : ended === game ? 'over' : 'play'
  const [shown, setShown] = useState<Shown | null>(null)
  const [aims, setAims] = useState(false)
  const [pick, setPick] = useState<number | null>(null)
  const [away, setAway] = useState(false)
  const [banner, setBanner] = useState('')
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
    (e: FairEvent, c: Game) => {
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
        case 'dance':
          sound.dance()
          return say(T.dance)
        case 'still':
          return say(T.still, 1600)
        case 'last':
          return view.me.end ? undefined : say(T.last, 4000)
        case 'left':
          if (e.guest !== view.me.guest) return say(T.someoneLeft)
          if (view.over) return // told at the end
          sound.win()
          return say(T.ending.left, 3200)
        case 'out':
          scene.current?.burst(whereIs(view.guests[e.guest].leg, e.t).p)
          if (e.seat === c.me) {
            if (view.over) return
            sound.lose()
            return say(T.ending.out, 3200)
          }
          sound.found()
          return say(T.outBy(c.nameOf(e.seat)), 3200)
        case 'miss':
          scene.current?.burst(whereIs(view.guests[e.guest].leg, e.t).p)
          sound.wrong()
          return say(e.by === view.me.guest ? T.wrong : T.someWrong, 3600)
      }
    },
    [say],
  )

  useEffect(() => {
    // Once the screen is left, the last frame may still come.
    const field = canvas.current!
    const arrow = pointer.current!
    let picture: FairScene
    try {
      picture = scene.current = new FairScene(field)
    } catch {
      return setFlat(true)
    }
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    const fit = new ResizeObserver(() => picture.resize(field.clientWidth, field.clientHeight))
    fit.observe(field)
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
        picture.draw({ guests: quiet.view.guests, t: quiet.now, me: null, arrow: false, pick: null, pan: [0, 0], work: 0, bell: null, wet: false, tap: null, dance: false, traces: null }, took, calm)
        arrow.hidden = true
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
        if (!eye.ended && c.results()) {
          eye.ended = now
          aim(false)
          eye.pan = [0, 0]
          const { end } = view.me
          // Whoever was out before the end has heard of it then.
          const early = end && view.guests[view.me.guest].gone! < view.t - 1
          say(early ? T.closed : T.ending[end ?? 'late'], 3000)
          if (!early) end === 'left' ? sound.win() : sound.lose()
          if (end === 'out' && !early) picture.burst(whereIs(view.guests[view.me.guest].leg, view.guests[view.me.guest].gone!).p)
          setTimeout(() => crowd.current === c && setEnded(c), calm ? 300 : LAST_LOOK_S * 1000)
        }
      } else if ((tune -= took) < 0) {
        tune = 2.4
        const music = placeOf('music')
        const far = apart(whereIs(view.guests[view.me.guest].leg, c.now).p, [music.x, music.y])
        if (view.dance) tune = 1.1
        if (far < 30) sound.fiddle(1 - far / 30)
      }
      if (eye.pick !== null && view.guests[eye.pick].gone !== undefined) aim(true)
      // The lines grow as the players have walked them.
      const grown = over ? Math.min(1, Math.max(0, (now - eye.ended) / 1000 - LAST_LOOK_S) / 3) : 0
      const traces = over && eye.ended && now - eye.ended > LAST_LOOK_S * 1000 ? lines(c, calm ? 1 : grown) : null
      picture.draw(
        {
          guests: view.guests, t: c.now, me: traces ? null : view.me.guest, arrow: !over && !view.me.end, pick: eye.pick, pan: eye.pan,
          work: view.me.since === null ? 0 : Math.min(1, (c.now - view.me.since) / STAND_S), bell: over ? null : eye.bell, wet: view.wet && !traces, dance: view.dance && !traces, tap: eye.tap, traces,
        },
        took,
        calm,
      )
      point(picture, field, arrow, over ? null : (eye.bell?.place ?? null))
      const left = Math.max(0, Math.ceil(view.closes - c.now))
      const next: Shown = { errands: view.me.errands, time: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, here: view.here, wait: Math.max(0, Math.ceil(view.me.rest - c.now)), end: view.me.end }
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

  useEffect(() => {
    crowd.current = game
    if (!game) return
    Object.assign(eyes.current, { pan: [0, 0], tap: null, bell: null, ended: 0 })
    scene.current?.evening(night)
    aim(false)
    setAway(false)
    if (game.view.over) return // come back after the end
    sound.open()
    say(title ? `${title}. ${T.start}` : T.start, 3000)
  }, [game, night, title, aim, say])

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
    if (eyes.current.aims && !c.view.me.end) {
      const guest = scene.current.guestAt(x, y, { guests: c.view.guests, t: c.now, me: c.view.me.guest })
      const near = guest !== null && apart(whereIs(c.view.guests[guest].leg, c.now).p, whereIs(c.view.guests[c.view.me.guest].leg, c.now).p) <= REACH
      if (guest !== null && !near) say(T.far, 1800)
      return aim(true, near ? guest : null)
    }
    const to = scene.current.ground(x, y)
    if (!to || c.view.me.end === 'left') return
    if (c.view.me.end === 'out') {
      // A false bell where the finger points.
      const place = PLACES.find((p) => apart(to, [p.x, p.y]) < p.r + AT_PLACE)
      if (!place) return
      if (c.now < c.view.me.rest) return say(T.ghostWait(Math.ceil(c.view.me.rest - c.now)), 1600)
      eyes.current.tap = { at: [place.x, place.y + place.r], age: 0 }
      return c.ring(place.id)
    }
    const now = performance.now()
    c.go(to, now - last.current < TWICE_MS)
    last.current = now
    eyes.current.tap = { at: to, age: 0 }
  }
  const press = () => {
    const c = crowd.current
    if (!c || c.view.over || c.view.me.end) return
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

      {phase === 'play' && shown?.end && (
        <section className="crowd-panel ghost" data-testid={`crowd-${shown.end}`}>
          <p>{shown.end === 'out' ? T.ghost : T.watching}</p>
          {shown.end === 'out' && <b>{shown.wait > 0 ? T.ghostWait(shown.wait) : T.ghostReady}</b>}
        </section>
      )}
      {phase === 'play' && shown && !shown.end && (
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

      {phase !== 'play' && children()}
    </main>
  )
}

/** How each player has walked, up to a part of the round, and a guest or two who had learnt it from them. */
function lines(c: Game, part: number): Picture['traces'] {
  const traces = (c.results() ?? []).map((r) => ({ line: traceOf(r.walks, Math.min(r.until, c.now * part), whereIs), color: TRACES[r.seat], name: r.seat === c.me ? T.you : c.nameOf(r.seat) }))
  if (part < 1) return traces
  const told = new Set<number | string>()
  for (const [guest, who] of c.likes()) {
    if (told.size === 2 || told.has(who)) continue
    told.add(who)
    const name = typeof who === 'string' ? T.like(who) : who === c.me ? T.likeYou : T.like(c.nameOf(who))
    traces.push({ line: [whereIs(c.view.guests[guest].leg, c.now).p], color: typeof who === 'string' ? C.ink : TRACES[who], name })
  }
  return traces
}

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
