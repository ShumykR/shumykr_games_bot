import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { aimView, badgeScale, counterPx, layoutAt, type Box } from './badges'
import { centerOn, clampView, COUNTER_MIN, limitsFor, openingView, overviewView, zoomAt, type Size, type View } from './viewport'

const DRAG_THRESHOLD = 8
const DOUBLE_TAP_MS = 300
/** Below this many pixels between neighbouring labels, territory names would collide. */
const NAMES_SPACING_PX = 82

interface Options {
  map: Size
  spacing: number
  /** Sample of the map's land, so that the opening view shows land rather than sea. */
  land: [number, number][]
  /** Where the opening zoom looks: the player's capital. */
  home: [number, number]
  /** Returns false when the tap hit open sea. */
  onTap: (screen: { x: number; y: number; clientX: number; clientY: number }, view: View) => boolean
}

/**
 * Pan and zoom of the map. The camera lives in refs and writes straight to the DOM,
 * so dragging does not re-render React.
 */
export function useCamera({ map, spacing, land, home, onTap }: Options) {
  const boxRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<SVGGElement>(null)
  const view = useRef<View>({ k: 1, x: 0, y: 0 })
  const size = useRef<Size>({ w: 0, h: 0 })
  const pointers = useRef(new Map<number, { x: number; y: number; startX: number; startY: number }>())
  const gesture = useRef({ moved: false, lastSeaTap: 0 })
  const animation = useRef(0)
  /** Where the player was looking before the camera left to follow the opponent. */
  const before = useRef<View | null>(null)
  const frame = useRef(0)
  const lastK = useRef(0)
  const [isOverview, setOverview] = useState(false)
  const [ready, setReady] = useState(false)

  const limits = () => limitsFor(map, size.current, spacing)

  const paint = () => {
    frame.current = 0
    const { k, x, y } = view.current
    const box = boxRef.current
    sceneRef.current?.setAttribute('transform', `translate(${x} ${y}) scale(${k})`)
    placeBadges()
    if (!box || k === lastK.current) return
    lastK.current = k
    // Counters keep their screen size: undo the zoom, then apply the clamped size (drawn for 40 px).
    // Zoomed out past what full counters fit, they shrink further and show the units only.
    box.classList.toggle('compact', k * spacing < COUNTER_MIN)
    box.style.setProperty('--counter-scale', String(counterPx(k, spacing) / 40 / k))
    // The chance badge carries text, so it stops shrinking earlier.
    box.style.setProperty('--badge-scale', String(badgeScale(k, spacing) / k))
    // The region frame thins out with the zoom, or in the overview it would hide whose land it is.
    box.style.setProperty('--frame-width', `${Math.max(3, Math.min(6, k * spacing * 0.12))}px`)
    box.classList.toggle('show-names', k * spacing >= NAMES_SPACING_PX)
    setOverview(k <= overviewView(map, size.current).k * 1.08)
  }

  /** What lies over the map, relative to it. */
  const covers = (): Box[] => {
    const box = boxRef.current!
    const origin = box.getBoundingClientRect()
    const over = box.parentElement!.querySelectorAll('.round-button, .aim-banner, .tutorial')
    return [...over].map((el) => {
      const r = el.getBoundingClientRect()
      return { left: r.left - origin.left, right: r.right - origin.left, top: r.top - origin.top, bottom: r.bottom - origin.top }
    })
  }

  /** Puts each chance badge above or below its counter, so that none hides another. */
  const placeBadges = () => {
    const badges = [...(boxRef.current?.querySelectorAll<SVGElement>('.chance') ?? [])]
    if (!badges.length) return
    const targets = badges.map((b): [number, number] => [Number(b.dataset.x), Number(b.dataset.y)])
    const source: [number, number] = [Number(badges[0].dataset.fromX), Number(badges[0].dataset.fromY)]
    const { below } = layoutAt(view.current, source, targets, spacing, covers())
    badges.forEach((badge, i) => badge.classList.toggle('below', below[i]))
  }

  /** Brings a selection and its targets into view, closer if their badges would pile up. */
  const aim = (source: [number, number], targets: [number, number][]) => {
    if (!size.current.w) return
    const next = aimView(view.current, source, targets, map, size.current, spacing, limits(), covers())
    if (!next) return
    before.current = null
    flyTo(next)
  }

  const set = (next: View) => {
    view.current = next
    if (!frame.current) frame.current = requestAnimationFrame(paint)
  }

  const flyTo = (target: View) => {
    cancelAnimationFrame(animation.current)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return set(target)
    const from = view.current
    const start = performance.now()
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - start) / 320))
      const e = 1 - (1 - p) ** 3
      set({ k: from.k + (target.k - from.k) * e, x: from.x + (target.x - from.x) * e, y: from.y + (target.y - from.y) * e })
      if (p < 1) animation.current = requestAnimationFrame(tick)
    }
    animation.current = requestAnimationFrame(tick)
  }

  const goHome = () => {
    before.current = null
    flyTo(openingView(map, size.current, home, spacing, land))
  }
  const toggleOverview = () => {
    before.current = null
    if (isOverview) goHome()
    else flyTo(overviewView(map, size.current))
  }

  /** Pans, keeping the zoom, if any of the points is off screen or too close to its edge. */
  const reveal = (points: [number, number][]) => {
    const { k, x, y } = view.current
    const { w, h } = size.current
    // The top margin is larger: a chance badge sits above its counter.
    const hidden = points.some(([px, py]) => px * k + x < 34 || px * k + x > w - 34 || py * k + y < 48 || py * k + y > h - 24)
    if (!hidden || !w) return
    const middleOf = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2
    const middle: [number, number] = [middleOf(points.map((p) => p[0])), middleOf(points.map((p) => p[1]))]
    flyTo(centerOn(middle, k, map, size.current, limits()))
  }

  /** Zooms to fit the points into what is left above `covered` pixels and below the map buttons. */
  const frameOn = (points: [number, number][], covered: number) => {
    const { w, h } = size.current
    if (!w) return
    const xs = points.map((p) => p[0])
    const ys = points.map((p) => p[1])
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    const free = Math.max(80, h - covered)
    const k = Math.min((w - 48) / (right - left), (free - 16) / (bottom - top), limits().max)
    before.current = null
    // Not clamped: a region at the map's edge must still clear the panel.
    flyTo({ k, x: w / 2 - ((left + right) / 2) * k, y: free / 2 - ((top + bottom) / 2) * k })
  }

  /** Like reveal, but the player gets their own view back with restore(). */
  const follow = (points: [number, number][]) => {
    before.current ??= view.current
    reveal(points)
  }
  const restore = () => {
    if (before.current) flyTo(before.current)
    before.current = null
  }

  useEffect(() => {
    const box = boxRef.current!
    const observer = new ResizeObserver(() => {
      const next = { w: box.clientWidth, h: box.clientHeight }
      if (!next.w || !next.h) return
      const first = !size.current.w
      size.current = next
      lastK.current = 0
      set(first ? openingView(map, next, home, spacing, land) : clampView(view.current, map, next, limits()))
      if (first) setReady(true)
    })
    observer.observe(box)
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      cancelAnimationFrame(animation.current)
      before.current = null
      const rect = box.getBoundingClientRect()
      set(zoomAt(view.current, Math.exp(-e.deltaY * 0.0015), e.clientX - rect.left, e.clientY - rect.top, map, size.current, limits()))
    }
    box.addEventListener('wheel', wheel, { passive: false })
    return () => {
      observer.disconnect()
      box.removeEventListener('wheel', wheel)
      cancelAnimationFrame(animation.current)
      cancelAnimationFrame(frame.current)
      frame.current = 0
    }
    // Set up once: the component is remounted for another map or match.
  }, [])

  const local = (e: ReactPointerEvent) => {
    const rect = boxRef.current!.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  const handlers = {
    onPointerDown: (e: ReactPointerEvent) => {
      if (e.button > 0) return
      cancelAnimationFrame(animation.current)
      e.currentTarget.setPointerCapture(e.pointerId)
      const p = local(e)
      if (!pointers.current.size) gesture.current.moved = false
      pointers.current.set(e.pointerId, { ...p, startX: p.x, startY: p.y })
      if (pointers.current.size > 1) gesture.current.moved = true
    },
    onPointerMove: (e: ReactPointerEvent) => {
      const pointer = pointers.current.get(e.pointerId)
      if (!pointer) return
      const p = local(e)
      if (!gesture.current.moved && Math.hypot(p.x - pointer.startX, p.y - pointer.startY) < DRAG_THRESHOLD) return
      gesture.current.moved = true
      before.current = null
      const others = [...pointers.current].filter(([id]) => id !== e.pointerId).map(([, v]) => v)
      const current = view.current
      if (others.length) {
        const [o] = others
        const before = Math.hypot(pointer.x - o.x, pointer.y - o.y)
        const after = Math.hypot(p.x - o.x, p.y - o.y)
        const panned = { ...current, x: current.x + (p.x - pointer.x) / 2, y: current.y + (p.y - pointer.y) / 2 }
        set(zoomAt(panned, before > 0 ? after / before : 1, (p.x + o.x) / 2, (p.y + o.y) / 2, map, size.current, limits()))
      } else {
        set(clampView({ ...current, x: current.x + p.x - pointer.x, y: current.y + p.y - pointer.y }, map, size.current, limits()))
      }
      pointer.x = p.x
      pointer.y = p.y
    },
    onPointerUp: (e: ReactPointerEvent) => {
      if (!pointers.current.delete(e.pointerId) || pointers.current.size || gesture.current.moved) return
      const hit = onTap({ ...local(e), clientX: e.clientX, clientY: e.clientY }, view.current)
      if (hit) return
      // Double tap on open sea goes back to the opening view. Land is left alone: there a second tap adds a unit.
      if (e.timeStamp - gesture.current.lastSeaTap < DOUBLE_TAP_MS) goHome()
      gesture.current.lastSeaTap = e.timeStamp
    },
    onPointerCancel: (e: ReactPointerEvent) => {
      pointers.current.delete(e.pointerId)
    },
  }

  return { boxRef, sceneRef, handlers, isOverview, ready, toggleOverview, reveal, follow, restore, frame: frameOn, placeBadges, aim }
}
