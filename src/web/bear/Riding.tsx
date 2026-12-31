/** The ride on the screen: the road above, the rider's own part below. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EASE_S, knock, roadFor, STEADY_V, type Ride } from '../../bear/ride'
import { isHome, pointsOf } from '../../bear/points'
import { partsOn, turnAt, WARN_S } from '../../bear/parts'
import { LENGTH, roadOf, type Animal } from '../../bear/road'
import type { BearSnapshot } from '../../shared/bearProtocol'
import { navigate } from '../router'
import { Avatar } from '../avatars'
import { Controls, type Panel, type Rider } from './Controls'
import type { OnlineBear } from './online'
import { BearScene } from './scene'
import { isMuted, setMuted, sound } from './sound'
import { partName, T } from './text'

const NAG_MS = 5000

/** Says what goes wrong or has just happened. Trouble has to last before it is named, and not too often. */
class Voice {
  private before: Ride | null = null
  private trouble: { text: string; since: number } | null = null
  private quietUntil = 0
  private knockedAt = 0
  private told = [0, 0] // the latest change of places that is announced, and that has come
  constructor(private readonly say: (text: string, ms: number) => void) {}

  /** What is worth hearing out: the small talk waits. */
  news(text: string, now: number): void {
    this.quietUntil = now + 2800
    this.say(text, 2800)
  }

  hear(s: Ride, now: number, room: BearSnapshot): void {
    const alone = room.players.length === 1
    const { before } = this
    this.before = s
    if (s.done) return
    const turns = [turnAt(s.t + WARN_S, room.swap), turnAt(s.t, room.swap)]
    if (!before) {
      this.told = turns
      return this.say(T.go, 1400)
    }
    if (room.swap && !alone) {
      const own = (turn: number) => partName(partsOn(room.players.length, turn, room.split)[room.you])
      const [soon, now] = turns
      // The ride on the phone may slip back a little, so each is said once.
      if (now > this.told[1]) {
        this.told = turns
        sound.swap()
        return this.say(T.swapped(own(now)), 1500)
      }
      if (soon > this.told[0]) {
        this.told[0] = soon
        sound.soon()
        return this.say(T.swapSoon(own(soon)), WARN_S * 1000)
      }
      if (soon > now && s.falls === before.falls) return // the warning stays
    }
    const { things, sectionAt, surfaceAt, top } = roadFor(s)
    if (s.falls > before.falls && s.fell) {
      s.fell === 'river' ? sound.splash() : sound.fall()
      return this.say(T.fell[s.fell], 1800)
    }
    for (const i of s.hit) if (!before.hit.includes(i)) sound.bump()
    if (s.wet > 0 && before.wet <= 0) sound.splash()
    if (now - this.knockedAt > 350 && knock(s) > 1.7) {
      this.knockedAt = now
      sound.bump()
    }
    if (s.cargo < before.cargo) return this.say(T.lost[s.cargo], s.cargo ? 1400 : 2600)
    // The nearest one answers.
    const heard = Object.keys(s.heard).map(Number).find((i) => !before.heard[i])
    if (heard !== undefined) {
      const kind = things[heard].kind as Animal
      sound.animal(kind)
      return this.say(T.answers[kind], 1000)
    }
    const { place } = sectionAt(s.d)
    if (place !== sectionAt(before.d).place) return this.say(T.place[place], 1500)
    if (surfaceAt(s.d).kind === 'planks' && surfaceAt(before.d).kind !== 'planks') return this.say(T.planks, 1500)
    if (before.d <= top + 4 && s.d > top + 4) return this.say(T.downhill, 1500)
    const text = s.down > 0 || s.since < 3 ? null : s.limp > 0.6 && !alone ? T.both : s.quarrel > 0.6 ? T.apart : s.since > EASE_S * 0.6 && s.v < STEADY_V * 0.7 ? T.slow : null
    if (!text) return void (this.trouble = null)
    if (this.trouble?.text !== text) this.trouble = { text, since: now }
    if (now - this.trouble.since < 1000 || now < this.quietUntil) return
    this.quietUntil = now + NAG_MS
    this.say(text, 1300)
  }
}

export function Riding({ session, room }: { session: OnlineBear; room: BearSnapshot }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const panel = useRef<Panel | null>(null)
  const bar = useRef<HTMLElement>(null)
  const stats = useRef<HTMLParagraphElement>(null)
  const [banner, setBanner] = useState('')
  const [flat, setFlat] = useState(false) // this device cannot draw in 3D
  const [led, setLed] = useState<boolean[]>([]) // whose parts the computer moves
  const [silent, setSilent] = useState(isMuted)
  const parts = room.players[room.you].parts
  const seed = room.ride?.seed ?? 0
  const crew = useRef(room)
  crew.current = room
  const turn = turnAt(room.ride?.t ?? 0, room.swap)
  const over = room.phase === 'over'
  const points = room.ride && pointsOf(room.ride)
  const home = !!room.ride && isHome(room.ride)

  useEffect(() => {
    let scene: BearScene
    try {
      scene = new BearScene(canvas.current!, roadOf(seed))
    } catch {
      return setFlat(true)
    }
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    const fit = new ResizeObserver(() => scene.resize(canvas.current!.clientWidth, canvas.current!.clientHeight))
    fit.observe(canvas.current!)
    let timer: ReturnType<typeof setTimeout>
    const voice = new Voice((text, ms) => {
      setBanner(text)
      clearTimeout(timer)
      timer = setTimeout(() => setBanner(''), ms)
    })
    let shown = ''
    let rests = false
    let gone: boolean[] = []
    let request = 0
    const frame = (now: number) => {
      request = requestAnimationFrame(frame)
      const view = session.advance()
      if (!view) return
      const { ride } = view
      if (session.resting !== rests) {
        rests = session.resting
        clearTimeout(timer)
        setBanner(rests ? T.resting : '')
      }
      voice.hear(ride, now, crew.current)
      const left = session.led(gone)
      if (left.join() !== gone.join()) {
        const { players } = crew.current
        const who = left.findIndex((is, i) => is !== !!gone[i])
        if (who >= 0 && players[who]) {
          left[who] ? sound.gone() : sound.returned()
          voice.news((left[who] ? T.gone : T.returned)(players[who].nick), now)
        }
        gone = left
        setLed(left)
      }
      scene.draw(ride, now, calm)
      if (!ride.done) panel.current?.draw(view)
      bar.current!.style.width = `${Math.min(100, (100 * ride.d) / LENGTH)}%`
      const text = [T.metres(Math.min(LENGTH, Math.floor(ride.d)), LENGTH), T.ping(Math.round(session.delay / 10) * 10), T.cargo(ride.cargo)].join('|')
      if (text !== shown) {
        shown = text
        stats.current!.replaceChildren(...text.split('|').map((t) => Object.assign(document.createElement('span'), { textContent: t })))
      }
    }
    request = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(request)
      clearTimeout(timer)
      fit.disconnect()
      scene.dispose()
    }
  }, [session, seed])

  const rider = useMemo<Rider>(
    () => ({ hold: (part, pull) => session.hold(part, pull), turn: (by) => session.turn(by), bell: () => (sound.bell(), session.send({ t: 'bell' })) }),
    [session],
  )
  const onPanel = useCallback((p: Panel | null) => void (panel.current = p), [])
  return (
    <main className="bear bear-ride" data-testid="bear-ride">
      <div className="bear-road">
        <canvas ref={canvas} aria-label={T.title} />
        <div className="bear-top">
          <div className="bear-way">
            <i ref={bar} />
            {roadOf(seed).sections.slice(1).map(({ from }) => (
              <b key={from} style={{ left: `${(100 * from) / LENGTH}%` }} />
            ))}
          </div>
          <p ref={stats} data-testid="bear-stats" />
        </div>
        <button type="button" className="bear-mute" aria-label={silent ? T.unmute : T.mute} onClick={() => (setMuted(!silent), setSilent(!silent))}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 9v6h4l6 5V4L7 9z" fill="currentColor" />
            <path d={silent ? 'M16 9l6 6M22 9l-6 6' : 'M16 8q4 4 0 8M19 5q6 7 0 14'} fill="none" stroke="currentColor" strokeWidth="2.4" />
          </svg>
        </button>
        {flat && <p className="bear-flat">{T.flat}</p>}
        <div className="bear-say" role="status">
          {banner && !over && <span>{banner}</span>}
        </div>
      </div>
      {!over && room.players.length > 1 && (
        <div key={`crew${turn}`} className={turn ? 'bear-crew swapped' : 'bear-crew'}>
          {room.players.map((p, i) => (
            <span key={i} className={i === room.you ? 'you' : led[i] ? 'led' : undefined}>
              <b>{i === room.you ? T.you : p.nick}</b>
              {led[i] ? T.led : partName(p.parts)}
            </span>
          ))}
        </div>
      )}
      {over ? (
        <section className="bear-over" data-testid="bear-over">
          <header>
            <h1>{home ? T.arrived : T.broken}</h1>
            <b data-testid="bear-points">{T.points(points!.total)}</b>
          </header>
          <p>
            {home ? T.welcome[room.ride!.cargo] : T.short(LENGTH - points!.way)} <b>{T.result(room.ride!.falls, Math.round(room.ride!.t))}</b>
          </p>
          <p className="bear-sum">{T.sum(points!.way, points!.time, points!.times)}</p>
          {room.medals && (
            <ul>
              {room.players.map((p, i) => (
                <li key={i}>
                  <Avatar index={p.avatar} photo={p.photo} size={32} />
                  <span>
                    <b>{T.medal[room.medals![i]]}</b>
                    {i === room.you ? T.you : p.nick}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div>
            <button type="button" className="bear-go" data-testid="bear-again" onClick={() => session.send({ t: 'again' })}>
              {T.again}
            </button>
            <button type="button" className="bear-plain" onClick={() => navigate('/games')}>
              {T.games}
            </button>
          </div>
        </section>
      ) : (
        <Controls key={`controls${turn}`} swapped={turn > 0} parts={parts} rider={rider} onPanel={onPanel} />
      )}
    </main>
  )
}
