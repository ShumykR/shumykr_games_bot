/** The rider's own part of the bicycle: a crank to turn, a grip to pull, a bear to lean. Drawn by React once, moved by `Panel` every frame. */
import { useEffect, useRef } from 'react'
import type { Part } from '../../bear/parts'
import { knock, LEAN, shaking, TURN_OUT, type Pull } from '../../bear/ride'
import type { OwnPull } from '../../shared/bearProtocol'
import type { View } from './online'
import { tap } from '../telegram'
import { T } from './text'

/** What the panel moves. A foot is turned, everything else is held at a place. */
export interface Rider {
  hold(part: keyof OwnPull, pull: Pull): void
  turn(by: number): void
  bell(): void
}

const TURN = 0.75 // radians of the bars at full pull
const SHAKES = 90 // units of the picture for a metre of the wheel
const LEANS = 24 // degrees of the bear on the panel at full lean
const deg = 180 / Math.PI
const clip = (v: number) => Math.max(-1, Math.min(1, v))
type Point = [x: number, y: number]

function point(svg: SVGSVGElement, e: PointerEvent): Point {
  const m = svg.getScreenCTM()!
  return [(e.clientX - m.e) / m.a, (e.clientY - m.f) / m.d]
}

/** One finger at a time holds a control. Returns how to let go of it. */
function grab(svg: SVGSVGElement, down: (at: Point) => boolean, move: (at: Point) => void, up: () => void): () => void {
  let id: number | null = null
  const release = () => {
    if (id === null) return
    id = null
    svg.classList.remove('held')
    up()
  }
  svg.onpointerdown = (e) => {
    e.preventDefault()
    if (id !== null || !down(point(svg, e))) return
    id = e.pointerId
    svg.classList.add('held')
    // A pointer that has already gone cannot be captured.
    if (e.isTrusted) svg.setPointerCapture(id)
  }
  svg.onpointermove = (e) => {
    if (e.pointerId === id) move(point(svg, e))
  }
  svg.onpointerup = svg.onpointercancel = svg.onlostpointercapture = (e) => {
    if (e.pointerId === id) release()
  }
  svg.oncontextmenu = (e) => e.preventDefault()
  return release
}

export class Panel {
  private readonly releases: (() => void)[] = []
  private readonly keys = new Set<string>()
  private readonly q: <E extends SVGElement>(name: string) => E | null
  private springs: Partial<Record<'hand' | 'body', number>> = {}
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  private tappedAt = 0

  constructor(
    root: HTMLElement,
    private readonly parts: readonly Part[],
    private readonly rider: Rider,
  ) {
    this.q = (name) => root.querySelector(`[data-p=${name}]`)
    const crank = this.q<SVGSVGElement>('crank')
    if (crank) {
      const angle = ([x, y]: Point) => Math.atan2(x - 85, 90 - y)
      let last = 0
      this.releases.push(
        grab(
          crank,
          (at) => {
            last = angle(at)
            rider.hold('foot', 0)
            return true
          },
          (at) => {
            // Close to the axle the angle means nothing.
            if (Math.hypot(at[0] - 85, at[1] - 90) < 12) return
            const now = angle(at)
            rider.turn(Math.atan2(Math.sin(now - last), Math.cos(now - last)))
            last = now
            crank.classList.add('used')
          },
          () => rider.hold('foot', null),
        ),
      )
    }
    const bars = this.q<SVGSVGElement>('bars')
    if (bars) {
      let from: { y: number; side: number } | null = null
      this.releases.push(
        grab(
          bars,
          ([x, y]) => {
            if (Math.hypot(x - 100, y - 92) < 28) {
              rider.bell()
              return false
            }
            // A rider with one hand has only its grip, wherever the finger lands.
            const side = this.has('leftHand') && this.has('rightHand') ? (x < 100 ? -1 : 1) : this.has('leftHand') ? -1 : 1
            from = { y, side }
            rider.hold('hand', 0)
            return true
          },
          ([, y]) => from && rider.hold('hand', clip((from.side * (y - from.y)) / 78 / TURN)),
          () => rider.hold('hand', null),
        ),
      )
    }
    const body = this.q<SVGSVGElement>('body')
    if (body) {
      let from = 0
      this.releases.push(
        grab(
          body,
          ([x]) => {
            from = x
            rider.hold('body', 0)
            return true
          },
          ([x]) => rider.hold('body', clip((x - from) / 48)),
          () => rider.hold('body', null),
        ),
      )
    }
    addEventListener('keydown', this.key)
    addEventListener('keyup', this.key)
    addEventListener('blur', this.letGo)
  }

  destroy(): void {
    this.letGo()
    removeEventListener('keydown', this.key)
    removeEventListener('keyup', this.key)
    removeEventListener('blur', this.letGo)
  }

  private has = (part: Part) => this.parts.includes(part)

  private letGo = () => {
    for (const release of this.releases) release()
    this.keys.clear()
    for (const part of ['foot', 'hand', 'body'] as const) this.rider.hold(part, null)
  }

  private key = (e: KeyboardEvent) => {
    if (!['KeyW', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) return
    e.preventDefault()
    const down = e.type === 'keydown'
    if (e.code === 'Space') {
      if (down && !e.repeat && this.q('bars')) this.rider.bell()
      return
    }
    if (down) this.keys.add(e.code)
    else this.keys.delete(e.code)
    if (e.code === 'KeyW') return down ? undefined : this.rider.hold('foot', null)
    const way = (this.keys.has('ArrowRight') ? 0.6 : 0) - (this.keys.has('ArrowLeft') ? 0.6 : 0)
    this.rider.hold(this.q('bars') ? 'hand' : 'body', way || null)
  }

  draw({ ride: s, pulls }: View): void {
    if (this.keys.has('KeyW')) this.rider.hold('foot', 0.5)
    const set = (name: string, key: string, value: string | number) => this.q(name)?.setAttribute(key, String(value))
    const x = Math.sin(s.crank) * 56
    const y = -Math.cos(s.crank) * 56
    set('arm', 'd', `M${85 + x} ${90 + y}L${85 - x} ${90 - y}`)
    set('leftFoot', 'transform', `translate(${85 + x} ${90 + y})`)
    set('rightFoot', 'transform', `translate(${85 - x} ${90 - y})`)
    set('ring', 'transform', `rotate(${s.crank * deg} 85 90)`)
    set('chain', 'stroke-dashoffset', (-s.crank * 37) % 14)
    this.q('ring')?.classList.toggle('even', s.pace > 0.6 && this.parts.length < 4)
    // What the wheels meet comes up into the hands and the feet.
    const { front, rear } = this.calm ? { front: 0, rear: 0 } : shaking(s)
    const jump = (y: number) => Math.max(-16, Math.min(16, -y * SHAKES))
    set('wheel', 'transform', `translate(0 ${jump(front)}) rotate(${s.bars * TURN * deg} 100 92)`)
    set('axle', 'transform', `translate(0 ${jump(rear)})`)
    const now = performance.now()
    const hard = knock(s)
    if (!this.calm && hard > 1 && now - this.tappedAt > 140) {
      this.tappedAt = now
      tap(hard > 1.8)
    }
    // A paw shows where each finger pulls.
    const paw = (name: string, at: Point, on: boolean) => {
      set(name, 'cx', at[0])
      set(name, 'cy', at[1])
      set(name, 'opacity', on ? 1 : 0)
    }
    const number = (part: Part) => (typeof pulls[part] === 'number' ? (pulls[part] as number) : 0)
    for (const [part, turn] of [['leftFoot', 0], ['rightFoot', Math.PI]] as const) {
      const at = s.crank + turn + number(part)
      paw(`${part}Paw`, [85 + Math.sin(at) * 56, 90 - Math.cos(at) * 56], pulls[part] !== null)
    }
    for (const [part, side] of [['leftHand', -76], ['rightHand', 76]] as const) {
      const at = number(part) * TURN
      paw(`${part}Paw`, [100 + side * Math.cos(at) - 37 * Math.sin(at), 92 + side * Math.sin(at) + 37 * Math.cos(at)], pulls[part] !== null)
    }
    // The bear on the panel goes with the finger, not with the slow bear on the road.
    const lean = this.springs.body === undefined ? s.body : this.springs.body
    this.springs.body = lean + ((typeof pulls.body === 'number' ? pulls.body : s.body) - lean) * 0.35
    set('bear', 'transform', `rotate(${this.springs.body * LEANS} 85 166)`)
    set('need', 'transform', `rotate(${clip((s.bars * s.v * TURN_OUT) / LEAN) * LEANS} 85 166)`)
  }
}

function Paw({ name, own }: { name: string; own: boolean }) {
  return <circle data-p={`${name}Paw`} className={own ? undefined : 'far'} r="9" fill="none" stroke="#fff3d3" strokeWidth="4" opacity="0" />
}
const Sole = () => (
  <g fill="#fff3d3" transform="translate(-13 -12) scale(.66)">
    <ellipse cx="7" cy="14" rx="4.500" ry="6" />
    <ellipse cx="15.500" cy="7" rx="4.500" ry="6.500" />
    <ellipse cx="25" cy="7" rx="4.500" ry="6.500" />
    <ellipse cx="33.500" cy="14" rx="4.500" ry="6" />
    <path d="M20 15c7 0 13 8 12 14-1 7-8 6-12 5-4 1-11 2-12-5-1-6 5-14 12-14z" />
  </g>
)

function Crank({ parts }: { parts: readonly Part[] }) {
  const foot = (part: 'leftFoot' | 'rightFoot', color: string) => (
    <g data-p={part} className={parts.includes(part) ? 'own' : 'far'}>
      <rect className="hold" x="-25" y="-15" width="50" height="30" rx="6" fill={color} stroke="#fff3d3" strokeWidth="3" />
      <Sole />
    </g>
  )
  return (
    <svg data-p="crank" data-testid="bear-crank" viewBox="0 0 170 180" role="img" aria-label={T.how.feet}>
      <g data-p="axle">
        <path data-p="chain" d="M80 54H-20M80 126H-20" stroke="#8b8170" strokeWidth="7" strokeDasharray="9 5" />
        <g data-p="ring">
          <circle className="teeth" cx="85" cy="90" r="37" fill="none" stroke="#f6bf2f" strokeWidth="7" strokeDasharray="6 5.620" />
          <circle cx="85" cy="90" r="32" fill="#f6bf2f" />
          <g fill="#22211f">
            <circle cx="85" cy="71" r="7.500" />
            <circle cx="101.500" cy="99.500" r="7.500" />
            <circle cx="68.500" cy="99.500" r="7.500" />
          </g>
      </g>
      <path data-p="arm" stroke="#fff3d3" strokeWidth="11" strokeLinecap="round" />
      <circle cx="85" cy="90" r="9" fill="#dc3a26" stroke="#fff3d3" strokeWidth="3" />
      {foot('rightFoot', '#13706d')}
      {foot('leftFoot', '#dc3a26')}
      <Paw name="leftFoot" own={parts.includes('leftFoot')} />
      <Paw name="rightFoot" own={parts.includes('rightFoot')} />
      <g className="hint">
        <path d="M127 30A73 73 0 0 1 158 92" fill="none" stroke="#fff3d3" strokeWidth="4" />
        <path d="M150 86l8 12 7-13z" fill="#fff3d3" />
      </g>
      </g>
    </svg>
  )
}

function Bars({ parts }: { parts: readonly Part[] }) {
  const grip = (part: 'leftHand' | 'rightHand', x: number) => (
    <g className={parts.includes(part) ? 'own' : 'far'}>
      <rect className="hold" x={x} y="100" width="27" height="58" rx="12" fill="#13706d" stroke="#fff3d3" strokeWidth="3" />
      <path d={`M${x + 2} 116h23M${x + 2} 128h23M${x + 2} 140h23`} stroke="#fff3d3" strokeWidth="2.500" />
    </g>
  )
  return (
    <svg data-p="bars" data-testid="bear-bars" viewBox="0 0 200 180" role="img" aria-label={T.how.hands}>
      <g data-p="wheel">
        <path d="M100 96V40" stroke="#dc3a26" strokeWidth="13" strokeLinecap="round" />
        <path d="M84 40h32l-5-20H89z" fill="#f6bf2f" stroke="#fff3d3" strokeWidth="3" strokeLinejoin="round" />
        <path d="M24 124Q28 84 66 84H134Q172 84 176 124" fill="none" stroke="#fff3d3" strokeWidth="10" strokeLinecap="round" />
        {grip('leftHand', 10)}
        {grip('rightHand', 163)}
        <g aria-label={T.bell}>
          <circle cx="100" cy="92" r="19" fill="#f6bf2f" stroke="#fff3d3" strokeWidth="3" />
          <circle cx="100" cy="92" r="6" fill="#dc3a26" />
        </g>
      </g>
      <Paw name="leftHand" own={parts.includes('leftHand')} />
      <Paw name="rightHand" own={parts.includes('rightHand')} />
    </svg>
  )
}

const Body = () => (
  <svg data-p="body" data-testid="bear-body" viewBox="0 0 170 180" role="img" aria-label={T.how.body}>
    <path d="M28 60A86 86 0 0 1 142 60" fill="none" stroke="#8b8170" strokeWidth="4" strokeDasharray="7 6" />
    <path d="M20 58l16-4-6 15zM150 58l-16-4 6 15z" fill="#8b8170" />
    <path data-p="need" d="M85 26l-10-17h20z" fill="#f6bf2f" />
    <path d="M60 168h50" stroke="#fff3d3" strokeWidth="10" strokeLinecap="round" />
    <g data-p="bear" className="own" stroke="#fff3d3" strokeWidth="3" strokeLinejoin="round">
      <circle cx="62" cy="52" r="12" fill="#7d4728" />
      <circle cx="108" cy="52" r="12" fill="#7d4728" />
      <path d="M48 162Q36 100 66 96H104Q134 100 122 162Z" fill="#7d4728" />
      <path d="M46 138H124L122 164H48Z" fill="#13706d" />
      <path d="M58 138L102 100M112 138L68 100" fill="none" stroke="#f6bf2f" strokeWidth="6" />
      <circle cx="85" cy="72" r="27" fill="#7d4728" />
      <path d="M58 96Q85 110 112 96" fill="none" stroke="#dc3a26" strokeWidth="11" strokeLinecap="round" />
      <circle className="hold" cx="46" cy="114" r="14" fill="#5d3119" />
      <circle className="hold" cx="124" cy="114" r="14" fill="#5d3119" />
      <ellipse cx="87" cy="46" rx="20" ry="5" fill="#f6bf2f" />
      <path d="M76 44q1-13 11-13t11 13z" fill="#f6bf2f" />
    </g>
  </svg>
)

/** `onPanel` gets what draws the controls, and null when they are gone. */
export function Controls({ parts, swapped, rider, onPanel }: { parts: readonly Part[]; swapped: boolean; rider: Rider; onPanel: (panel: Panel | null) => void }) {
  const root = useRef<HTMLDivElement>(null)
  const held = parts.join()
  useEffect(() => {
    const panel = new Panel(root.current!, parts, rider)
    onPanel(panel)
    return () => {
      panel.destroy()
      onPanel(null)
    }
  }, [held, rider])
  const feet = parts.some((p) => p.endsWith('Foot'))
  const hands = parts.some((p) => p.endsWith('Hand'))
  return (
    <div ref={root} className={`bear-panel${feet && hands ? '' : ' one'}${swapped ? ' swapped' : ''}`}>
      {feet && <Crank parts={parts} />}
      {hands && <Bars parts={parts} />}
      {parts.includes('body') && <Body />}
    </div>
  )
}
