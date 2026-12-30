/** The ride on the screen: the road above, the rider's own part below. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EASE_S, STEADY_V, type Ride } from '../../bear/ride'
import { LENGTH, surfaceAt, THINGS, type Animal } from '../../bear/road'
import type { BearSnapshot } from '../../shared/bearProtocol'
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
  constructor(private readonly say: (text: string, ms: number) => void) {}

  hear(s: Ride, now: number, alone: boolean): void {
    const { before } = this
    this.before = s
    if (!before) return this.say(T.go, 1400)
    if (s.falls > before.falls && s.fell) {
      sound.fall()
      return this.say(T.fell[s.fell], 1800)
    }
    for (const i of s.hit) if (!before.hit.includes(i)) THINGS[i].kind === 'puddle' ? sound.splash() : sound.bump()
    if (s.cargo < before.cargo) return this.say(T.lost[s.cargo], 1400)
    // The nearest one answers.
    const heard = Object.keys(s.heard).map(Number).find((i) => !before.heard[i])
    if (heard !== undefined) {
      const kind = THINGS[heard].kind as Animal
      sound.animal(kind)
      return this.say(T.answers[kind], 1000)
    }
    const ground = surfaceAt(s.d).kind
    if (ground !== surfaceAt(before.d).kind) return this.say(T.ground[ground], 1300)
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
  const [silent, setSilent] = useState(isMuted)
  const parts = room.players[room.you].parts

  useEffect(() => {
    let scene: BearScene
    try {
      scene = new BearScene(canvas.current!)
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
      voice.hear(ride, now, parts.length === 4)
      scene.draw(ride, now, calm)
      panel.current?.draw(view)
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
  }, [session])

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
          {banner && <span>{banner}</span>}
        </div>
      </div>
      {room.players.length > 1 && (
        <div className="bear-crew">
          {room.players.map((p, i) => (
            <span key={i} className={`${i === room.you ? 'you' : ''}${p.online ? '' : ' away'}`}>
              <b>{i === room.you ? T.you : p.nick}</b>
              {partName(p.parts)}
            </span>
          ))}
        </div>
      )}
      <Controls parts={parts} rider={rider} onPanel={onPanel} />
    </main>
  )
}
