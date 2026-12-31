/** The kitchen under the finger, and the same kitchen in the show. What lies over it is the business of `KitchenApp`. */
import { useEffect, useRef, useState } from 'react'
import { dishOf, FOODS, type DishId, type Food } from '../../kitchen/food'
import type { Result } from '../../kitchen/party'
import { apply, can, flares, foams, isCut, LOOK_S, MOST_ACTS, newKitchen, pass, taste, wraps, type Act, type Done, type Kitchen, type Vessel } from '../../kitchen/stove'
import { KitchenScene, type Load, type Tool } from './scene'
import { buzz, sound } from './sound'
import { T } from './text'

export type View =
  | { k: 'idle' }
  | {
      k: 'shift'; kitchen: Kitchen; seconds: number; teach?: DishId
      /** In a room: what this player has done before a reload, by whose clock it ends (as Date.now()), and who hears of the acts on the way. */
      acts?: Done[]; until?: number; onActs?: (acts: Done[]) => void
      onEnd: (acts: Done[], seconds: number, kitchen: Kitchen) => void
    }
  | { k: 'still'; kitchen: Kitchen }
  | { k: 'plate'; vessel: Vessel; open: boolean }
  | { k: 'replay'; result: Result; onShift: (n: number) => void; onSlip: (text: string) => void; onEnd: () => void }
export type Pictures = Partial<Record<Food, string>>

/** The show goes so many times faster, and slows down where it went wrong. */
const FAST = 6
const SLOW = 1.1
const POUR_S = 0.45
const TASTE_S = 0.8
/** So often a room hears what has been done, in case the player goes. */
const TELL_S = 4

const heard = (a: Act, k: Kitchen) => {
  switch (a.k) {
    case 'cut':
      return k.board?.fill ? sound.drop() : sound.chop()
    case 'cover':
      return sound.lid(0)
    case 'put':
    case 'pour':
      if (a.to === 'board') return sound.drop()
      return k[a.to].water ? sound.splash() : k[a.to].on ? sound.sizzle() : sound.drop()
    case 'water':
      return sound.water()
    case 'salt':
    case 'sugar':
      return sound.shake()
    case 'fire':
      return k[a.to].on ? sound.fire() : sound.off()
    case 'taste':
      return sound.taste()
    case 'bin':
      return sound.bin()
  }
}

export function Stage({ view, full = true, onPictures, children }: { view: View; full?: boolean; onPictures: (p: Pictures) => void; children?: React.ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const bin = useRef<HTMLDivElement>(null)
  const clock = useRef<HTMLSpanElement>(null)
  const scene = useRef<KitchenScene | null>(null)
  const shown = useRef(view)
  const step = useRef<(dt: number) => void>(() => {})
  const finish = useRef(() => {})
  const act = useRef<(a: Act) => boolean>(() => false)
  const live = useRef<Kitchen | null>(null)
  const drag = useRef<{ id: number; load: Load | null; board: boolean; x: number; y: number; way: number; far: number; held: number; at: [number, number]; from: string } | null>(null)
  const [flat, setFlat] = useState(false)
  const [note, setNote] = useState('')
  const [hint, setHint] = useState('')
  const [bins, setBins] = useState(false)
  /** The shift is done, and the others are not. */
  const [idle, setIdle] = useState(false)
  const told = useRef(0)
  const say = (text: string, seconds = 2.2) => {
    told.current = seconds
    setNote(text)
  }
  shown.current = view

  useEffect(() => {
    const field = canvas.current!
    let picture: KitchenScene
    try {
      picture = scene.current = new KitchenScene(field, matchMedia('(prefers-reduced-motion: reduce)').matches)
    } catch {
      return setFlat(true)
    }
    picture.enter(newKitchen())
    onPictures(Object.fromEntries(FOODS.map((f) => [f, picture.picture(f)])))
    const fit = new ResizeObserver(() => picture.resize(field.clientWidth, field.clientHeight))
    fit.observe(field)
    let before = performance.now()
    let request = 0
    const frame = (at: number) => {
      request = requestAnimationFrame(frame)
      // While the page is hidden nothing burns.
      const dt = Math.min(0.5, Math.max(0, (at - before) / 1000))
      before = at
      if (told.current > 0 && (told.current -= dt) <= 0) setNote('')
      step.current(dt)
      picture.draw(Math.min(dt, 0.1))
    }
    request = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(request)
      fit.disconnect()
      picture.dispose()
      scene.current = null
    }
    // The scene lives as long as the screen.
  }, [])

  useEffect(() => scene.current?.stock(full), [full])
  // Each view begins once.
  useEffect(() => {
    const picture = scene.current
    if (!picture) return
    step.current = () => {}
    act.current = () => false
    finish.current = () => {}
    live.current = null
    setNote('')
    setHint('')
    setIdle(false)
    if (view.k === 'idle') return
    if (view.k === 'still') return picture.enter(view.kitchen)
    if (view.k === 'plate') return picture.serve(view.vessel, view.open)
    if (view.k === 'shift') {
      const k = structuredClone(view.kitchen)
      const acts: Done[] = []
      let [now, whole, over, told, alarm] = [0, -1, false, 0, false]
      for (const a of view.acts ?? []) {
        pass(k, now, a.at)
        now = Math.max(now, a.at)
        if (apply(k, a)) acts.push(a)
      }
      let heardAt = now
      const tell = () => {
        if (over || acts.length === told) return
        told = acts.length
        heardAt = now
        view.onActs?.(acts)
      }
      live.current = k
      picture.enter(k)
      const end = () => {
        if (over) return
        over = true
        setIdle(true)
        drop()
        view.onEnd(acts, now, k)
      }
      finish.current = end
      act.current = (a) => {
        if (over || acts.length >= MOST_ACTS || !apply(k, a)) return false
        acts.push({ ...a, at: now })
        heard(a, k)
        return true
      }
      step.current = (dt) => {
        if (over) return
        // The clock of a room goes on while the page is hidden.
        const next = Math.min(view.seconds, view.until === undefined ? now + dt : Math.max(now, view.seconds - (view.until - Date.now()) / 1000))
        pass(k, now, next)
        now = next
        hold(dt)
        const left = Math.ceil(view.seconds - now)
        if (left !== whole) {
          whole = left
          if (clock.current) {
            clock.current.textContent = `0:${String(left).padStart(2, '0')}`
            clock.current.classList.toggle('late', left <= 5)
          }
          if (left <= 5 && left > 0) sound.tick()
        }
        const burns = flares(k.pan)
        if (burns && !alarm) {
          sound.flare()
          buzz([60, 60, 60])
        }
        alarm = burns
        if (burns || foams(k.pot)) setHint(burns ? T.cover : T.foam)
        else setHint(view.teach ? teach(k, view.teach) : now < LOOK_S ? T.look : '')
        if (now >= view.seconds) end()
        else if (now - heardAt > TELL_S) tell()
      }
      const hides = () => document.hidden && tell()
      document.addEventListener('visibilitychange', hides)
      return () => document.removeEventListener('visibilitychange', hides)
    }
    // The show: the same acts by the same rules, only faster.
    const k = newKitchen()
    const { shifts, slips } = view.result
    let [n, now, next, wrong, wait] = [0, 0, 0, 0, 0.7]
    picture.enter(k)
    view.onShift(0)
    let over = false
    step.current = (dt) => {
      if (over) return
      if (wait > 0) return void (wait -= dt)
      const s = shifts[n]
      const trouble = slips[wrong]
      const near = trouble && trouble.shift === n && trouble.at - now < 0.9
      const to = Math.min(s.seconds, now + dt * (near ? SLOW : FAST))
      while (next < s.acts.length && s.acts[next].at <= to) {
        const a = s.acts[next++]
        pass(k, now, a.at)
        now = Math.max(now, a.at)
        if (apply(k, a)) heard(a, k)
      }
      pass(k, now, to)
      now = to
      if (trouble && trouble.shift === n && trouble.at <= now) {
        view.onSlip(T.slip(trouble))
        sound.oops()
        wait = 1.5
        // Those of the same moment are one trouble.
        while (slips[wrong]?.shift === n && slips[wrong].at <= now + 0.3) wrong++
        return
      }
      if (now < s.seconds) return
      if (++n === shifts.length) {
        over = true
        return view.onEnd()
      }
      ;[now, next, wait] = [0, 0, 0.8]
      sound.door()
      view.onShift(n)
    }
  }, [view])

  /** A jug or a spoon over a pot does its work while it is held. */
  const hold = (dt: number) => {
    const d = drag.current
    const picture = scene.current
    if (d?.load?.k !== 'tool' || !picture) return
    const to = picture.over(...d.at)
    if (!to) return void (d.held = 0)
    d.held += dt
    const { tool } = d.load
    if (d.held < (tool === 'taste' ? TASTE_S : POUR_S)) return
    d.held = 0
    if (tool !== 'taste') {
      if (!act.current({ k: tool, to })) say(T.noRoom)
      return
    }
    if (act.current({ k: 'taste', to })) {
      say(T.tasted(taste(live.current![to])), 3.5)
      drop()
    }
  }
  const drop = () => {
    drag.current = null
    if (scene.current) {
      scene.current.carry(null)
      scene.current.lent = false
    }
    setBins(false)
  }
  const down = (e: React.PointerEvent) => {
    const picture = scene.current
    const k = live.current
    if (!picture || !k || drag.current) return
    const at = picture.at(e.clientX, e.clientY)
    if (!at) return
    if (at.k === 'knob') {
      act.current({ k: 'fire', to: at.to })
      return buzz(15)
    }
    if (at.k === 'pot' && at.to === 'pan' && act.current({ k: 'cover' })) return buzz(25)
    try {
      canvas.current!.setPointerCapture(e.pointerId)
    } catch {
      // The finger is gone already.
    }
    const load: Load | null = at.k === 'food' ? { k: 'food', food: at.food, cut: 0 } : at.k === 'tool' ? { k: 'tool', tool: at.tool as Tool } : at.k === 'pot' ? { k: 'pot', to: at.to } : null
    if (at.k === 'board' && !k.board) return
    if (at.k === 'pot' && !can(k, { k: 'bin', to: at.to })) return
    drag.current = { id: e.pointerId, load: null, board: at.k === 'board', x: e.clientX, y: e.clientY, way: 0, far: 0, held: 0, at: [e.clientX, e.clientY], from: at.k }
    const d = drag.current
    // The pot itself is lifted only when it is really pulled.
    if (load && load.k !== 'pot') {
      d.load = load
      picture.carry(load, e.clientX, e.clientY)
      sound.lift()
    }
  }
  const move = (e: React.PointerEvent) => {
    const picture = scene.current
    const k = live.current
    const d = drag.current
    if (!picture || !k || !d || d.id !== e.pointerId) return
    d.at = [e.clientX, e.clientY]
    d.far = Math.max(d.far, Math.hypot(e.clientX - d.x, e.clientY - d.y))
    if (d.load) return picture.carry(d.load, e.clientX, e.clientY)
    if (d.from === 'pot') {
      if (d.far < 24) return
      const to = picture.over(d.x, d.y)
      if (!to) return drop()
      d.load = { k: 'pot', to }
      picture.carry(d.load, e.clientX, e.clientY)
      sound.lift()
      return setBins(true)
    }
    if (!k.board) return
    const b = canvas.current!.getBoundingClientRect()
    if (picture.onBoard(e.clientX, e.clientY) || Math.abs(e.clientY - d.y) < b.height * 0.09) {
      // One pass of the finger is one stroke of the knife, whichever way it goes.
      const way = e.clientX - d.x
      if (Math.abs(way) > 34 && Math.sign(way) !== d.way) {
        d.way = Math.sign(way)
        if (act.current({ k: 'cut' })) buzz(12)
        else if (k.board.food === 'flour') say(T.needFill)
      }
      // The next pass is counted from where this one has turned.
      if (d.way && Math.sign(way) === d.way) d.x = d.way > 0 ? Math.max(d.x, e.clientX - 35) : Math.min(d.x, e.clientX + 35)
      return
    }
    d.load = { k: 'food', food: k.board.food, cut: k.board.food === 'flour' && !k.board.fill ? -2 : k.board.cut, ...(k.board.fill ? { fill: k.board.fill } : {}) }
    picture.lent = true
    picture.carry(d.load, e.clientX, e.clientY)
    sound.lift()
    setBins(true)
  }
  const up = (e: React.PointerEvent) => {
    const picture = scene.current
    const k = live.current
    const d = drag.current
    if (!picture || !k || !d || d.id !== e.pointerId) return
    const { load, board, far } = d
    const [x, y] = [e.clientX, e.clientY]
    const b = bin.current?.getBoundingClientRect()
    const binned = !!b && y > b.top - 12 && x > b.left - 12 && x < b.right + 12
    drop()
    if (e.type === 'pointercancel') return
    // A tap on the board is a stroke too.
    if (!load) return void (board && far < 12 && act.current({ k: 'cut' }) && buzz(12))
    if (load.k === 'pot') return void (binned && act.current({ k: 'bin', to: load.to }))
    if (load.k === 'tool') return void (far < 12 && say(T.hold))
    if (binned && board) return void act.current({ k: 'bin', to: 'board' })
    if (far < 12) return say(T.drag)
    const to = picture.over(x, y) ?? (picture.onBoard(x, y) ? 'board' : null)
    if (!to || (board && to === 'board')) return
    if (board && to !== 'board') return void (act.current({ k: 'pour', to }) || (sound.no(), say(T.noRoom)))
    if (!act.current({ k: 'put', food: load.food, to })) {
      sound.no()
      say(to === 'board' ? (load.food === 'milk' ? T.spills : T.busy) : T.noRoom)
    }
  }

  if (flat)
    return (
      <main className="kit">
        <p className="kit-flat" role="alert">
          {T.flat}
        </p>
      </main>
    )
  return (
    <main className="kit" data-testid={`kitchen-${view.k}`}>
      <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
      {view.k === 'shift' && !idle && (
        <>
          <button type="button" className="kit-clock" aria-label={T.ready} data-testid="kitchen-ready" onClick={() => finish.current()}>
            <span ref={clock} />
            <small>{T.ready}</small>
          </button>
          <p className={`kit-say${note || hint ? '' : ' none'}`} aria-live="polite" data-testid="kitchen-hint">
            {note || hint}
          </p>
          <div ref={bin} className={`kit-bin${bins ? ' on' : ''}`} aria-hidden={!bins}>
            {T.bin}
          </div>
        </>
      )}
      {children}
    </main>
  )
}

/** The next thing to be done by somebody who has never been here. */
function teach(k: Kitchen, id: DishId): string {
  const { pot, need, roll } = dishOf(id)
  const v = k[pot]
  if (k.board) {
    const { food, fill } = k.board
    if (roll && food === roll[0] && wraps(k.board)) return T.hint.fill(T.food[roll[1]])
    if (fill && !isCut(k.board)) return T.hint.wrap
    return !need[food] || isCut(k.board) ? T.hint.pour : T.hint.cut
  }
  if (!v.items.length) return roll ? T.hint.base(T.food[roll[0]]) : Object.values(need).some(Boolean) ? T.hint.food : T.hint.whole(pot)
  if (dishOf(id).water && !v.water) return T.hint.water
  return v.on ? '' : T.hint.fire
}
