/** Everything in the kitchen, made of simple solids and painted with a wide brush, as in an old cookery book. */
import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, ColorManagement, CylinderGeometry, Euler, Float32BufferAttribute, LatheGeometry, Matrix4, MeshLambertMaterial, Quaternion,
  RepeatWrapping, SphereGeometry, TorusGeometry, Vector2, Vector3,
} from 'three'
import type { Food } from '../../kitchen/food'

ColorManagement.enabled = false

type Part = [geometry: BufferGeometry, color: string, x?: number, y?: number, z?: number, rx?: number, ry?: number, rz?: number]
/** Lots that are the same every time: the brush does not jump about. */
export const lots = (n: number) => () => (n = (n * 16807) % 2147483647) / 2147483647

/** Strokes of gouache, a little lighter and darker, warmer and cooler: the colour itself is in the vertices. */
function strokes(): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const q = c.getContext('2d')!
  const r = lots(41)
  q.fillStyle = '#e6e4e2'
  q.fillRect(0, 0, 256, 256)
  q.lineCap = 'round'
  for (let i = 0; i < 130; i++) {
    const [x, y, l] = [r() * 256, r() * 256, 40 + r() * 90]
    q.globalAlpha = 0.14 + r() * 0.24
    q.strokeStyle = ['#ffffff', '#fff6ea', '#c9c4c6', '#bcb2b4', '#f3e6da'][Math.floor(r() * 5)]
    q.lineWidth = 6 + r() * 20
    for (const dx of [-256, 0, 256])
      for (const dy of [-256, 0, 256]) {
        q.beginPath()
        q.moveTo(x + dx - l / 2, y + dy)
        q.quadraticCurveTo(x + dx, y + dy - 14, x + dx + l / 2, y + dy + (r() - 0.5) * 22)
        q.stroke()
      }
  }
  const t = new CanvasTexture(c)
  t.wrapS = t.wrapT = RepeatWrapping
  return t
}
let gouache: MeshLambertMaterial | null = null
export const paint = () => (gouache ??= new MeshLambertMaterial({ map: strokes(), vertexColors: true }))

export function solid(parts: readonly Part[], brush = 1): BufferGeometry {
  const [position, normal, color, uv]: number[][] = [[], [], [], []]
  for (const [geometry, look, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0] of parts) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone()
    g.applyMatrix4(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz)), new Vector3(1, 1, 1)))
    // Arrays of thousands: too many for a call with spread arguments in some browsers.
    for (const v of g.attributes.position.array) position.push(v)
    for (const v of g.attributes.normal.array) normal.push(v)
    for (const v of g.attributes.uv.array) uv.push(v * brush + x * 0.13 + z * 0.07)
    const c = new Color(look)
    for (let i = 0; i < g.attributes.position.count; i++) color.push(c.r, c.g, c.b)
  }
  const all = new BufferGeometry()
  all.setAttribute('position', new Float32BufferAttribute(position, 3))
  all.setAttribute('normal', new Float32BufferAttribute(normal, 3))
  all.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  all.setAttribute('color', new Float32BufferAttribute(color, 3))
  return all
}
export const box = (a: number, b: number, c: number) => new BoxGeometry(a, b, c)
export const lathe = (p: number[][], n = 26) => new LatheGeometry(p.map(([x, y]) => new Vector2(x, y)), n)
export const ball = (r: number, sx = 1, sy = 1, sz = 1) => new SphereGeometry(r, 16, 12).scale(sx, sy, sz)
export const rod = (r: number, h: number, n = 20, top = r) => new CylinderGeometry(top, r, h, n)
export const ring = (r: number, t: number, n = 30) => new TorusGeometry(r, t, 8, n)

const GREEN = '#6b8f47'
const FOOD: Record<Food, () => Part[]> = {
  beet: () => [[lathe([[0, -0.42], [0.03, -0.32], [0.2, -0.2], [0.31, 0], [0.25, 0.18], [0.08, 0.25], [0, 0.25]]), '#9a2458', 0, 0.3, 0, 1.1, 0, 0.3], ...[-0.5, 0, 0.5].map((a): Part => [ball(0.24, 0.35, 1.1, 0.12), GREEN, a * 0.3 - 0.06, 0.42, -0.36, -1, a, a * 0.5])],
  potato: () => [[ball(0.32, 1.25, 0.8, 0.95), '#d3a469', 0, 0.25, 0, 0, 0.5], [ball(0.22, 1.2, 0.85, 1), '#c4925a', 0.2, 0.18, 0.24]],
  cabbage: () => [[ball(0.36), '#a9c47c', 0, 0.34], ...[0, 1, 2, 3].map((i): Part => [ball(0.37, 1, 0.92, 0.42), i % 2 ? '#8fb364' : '#bcd392', Math.cos(i * 1.57) * 0.1, 0.32, Math.sin(i * 1.57) * 0.1, 0.25, i * 1.57 + 0.5, 0]), [ball(0.2, 1, 0.4, 1), '#dbe8b8', 0.02, 0.66]],
  onion: () => [[lathe([[0, -0.27], [0.18, -0.24], [0.31, -0.03], [0.24, 0.16], [0.07, 0.27], [0.03, 0.46], [0, 0.47]]), '#e09a4e', 0, 0.27, 0, 0.15, 0, -0.2]],
  apple: () => [[lathe([[0, -0.2], [0.14, -0.26], [0.3, 0], [0.27, 0.2], [0.12, 0.27], [0, 0.2]]), '#d23c33', 0, 0.27], [box(0.03, 0.18, 0.03), '#4a2a18', 0, 0.56, 0, 0, 0, 0.2], [ball(0.13, 1.2, 0.25, 0.6), GREEN, 0.13, 0.58, 0, 0, 0, 0.4]],
  berry: () => [...([[-0.16, 0.08], [0.17, 0.12], [0, -0.16]] as const).map(([x, z]): Part => [ball(0.17), '#ab2440', x, 0.17, z]), [ball(0.13, 1.3, 0.25, 0.7), GREEN, 0.05, 0.34, -0.1]],
  egg: () => [[ball(0.21, 1, 1.25, 1), '#efc49a', -0.13, 0.22, 0, 1.2, 0, -0.13], [ball(0.21, 1, 1.25, 1), '#fbe6d0', 0.2, 0.22, 0.1, 1.2, 0, 0.2]],
  salo: () => [[box(0.66, 0.2, 0.42), '#fdeee4', 0, 0.2, 0, 0, 0.35], [box(0.67, 0.06, 0.43), '#d9a07a', 0, 0.08, 0, 0, 0.35], [box(0.67, 0.045, 0.43), '#e58d86', 0, 0.21, 0, 0, 0.35]],
  meat: () => [[ball(0.36, 1.15, 0.5, 0.9), '#c24646', 0, 0.18], [ring(0.32, 0.055), '#fbe0d2', 0, 0.2, 0, Math.PI / 2], [rod(0.09, 0.06, 14), '#fff6e8', -0.09, 0.36]],
  pumpkin: () => [...Array.from({ length: 7 }, (_, i): Part => [ball(0.25, 0.75, 1, 1), i % 2 ? '#e58a2e' : '#f09c3c', Math.cos(i * 0.9) * 0.17, 0.25, Math.sin(i * 0.9) * 0.17]), [rod(0.05, 0.16, 8), '#5f7a3c', 0.02, 0.55, 0, 0, 0, 0.3]],
  flour: () => [[lathe([[0, 0], [0.27, 0], [0.32, 0.3], [0.22, 0.46], [0.29, 0.6], [0.24, 0.6], [0, 0.5]]), '#c9a77a', 0, 0.02], [ball(0.24, 1, 0.5, 1), '#fffdf8', 0, 0.55]],
  cheese: () => Array.from({ length: 16 }, (_, i): Part => [ball(0.15 + (i % 3) * 0.02), i % 3 ? '#fffdf6' : '#efe4cf', Math.cos(i * 2.4) * 0.3 * Math.sqrt(1 - i / 16), 0.1 + (i / 16) * 0.34, Math.sin(i * 2.4) * 0.28 * Math.sqrt(1 - i / 16)]),
  millet: () => [[lathe([[0, 0], [0.2, 0], [0.37, 0.27], [0.33, 0.28], [0, 0.2]]), '#3f659f', 0, 0.03], [ball(0.31, 1, 0.42, 1), '#efc13f', 0, 0.28]],
  milk: () => [[lathe([[0, 0], [0.2, 0], [0.22, 0.36], [0.11, 0.55], [0.11, 0.7], [0, 0.7]]), '#fdfdfb', 0, 0.02], [rod(0.125, 0.07, 14), '#d23c33', 0, 0.74], [box(0.2, 0.16, 0.02), '#7fa7d5', 0, 0.24, 0.215]],
  fish: () => [[ball(0.34, 1.35, 0.42, 0.62), '#7fa7b5', -0.04, 0.17, 0, 0, 0.5], [ball(0.3, 1.2, 0.3, 0.5), '#dbe8e6', -0.04, 0.11, 0.04, 0, 0.5], [ball(0.17, 0.9, 0.3, 1.1), '#5f8a9c', 0.4, 0.17, -0.22, 0, 0.5], [ball(0.035), '#2c2024', -0.3, 0.27, 0.24]],
}
const FLESH: Record<Food, string> = { beet: '#b5316a', potato: '#f6e3ad', cabbage: '#cfe0a4', onion: '#fbf1e2', apple: '#f8eabb', berry: '#a02040', egg: '#fff8ea', salo: '#fdeee4', meat: '#cd5a52', fish: '#e9d5c4', pumpkin: '#f3a03c', flour: '#f7e7c4', cheese: '#fffaf0', millet: '#efc13f', milk: '#ffffff' }
/** These run or spread as soon as they are in a pot. */
export const LOOSE: readonly Food[] = ['egg', 'flour', 'millet', 'milk']
const puddle = (color: string, wide = 0.4): Part[] => [[ball(wide, 1.1, 0.12, 0.95), color, 0, 0.04]]

export type State = 'raw' | 'ready' | 'brown' | 'burnt'
const BURNT = '#3a2c2b'
/** What the fire does to a colour: golden first, then brown. */
const tinted = (color: string, state: State) => (state === 'raw' ? color : state === 'burnt' ? BURNT : `#${new Color(color).lerp(new Color(state === 'ready' ? '#e0a04a' : '#8a5228'), state === 'ready' ? 0.28 : 0.55).getHexString()}`)

const made = new Map<string, BufferGeometry>()
/** `cut` -1: spread in a pot, -2: flour kneaded on the board. `fill`: what is wrapped in it. */
export function food(what: Food, cut = 0, state: State = 'raw', fill?: Food): BufferGeometry {
  const id = `${what}${cut}${state}${fill ?? ''}`
  let g = made.get(id)
  if (g) return g
  const r = lots(what.length * 31 + what.charCodeAt(0))
  const chunks = (n: number, size: number, wide: number): Part[] =>
    Array.from({ length: n }, (_, i) => [box(size, size * 0.75, size * 0.9), tinted(FLESH[what], state), Math.cos(i * 2.4) * wide * Math.sqrt(i / n), size * 0.4 + (i % 3) * 0.04, Math.sin(i * 2.4) * wide * Math.sqrt(i / n), (r() - 0.5) * 0.7, r() * 3, (r() - 0.5) * 0.7])
  if (fill) {
    const skin = tinted(FLESH[what], state)
    const stuff = tinted(FLESH[fill], state)
    if (cut < 3) g = solid([[ball(0.5, 1, 0.12, 0.85), skin, 0, 0.05], ...[0, 1, 2, 3, 4].map((i): Part => [ball(0.12), stuff, Math.cos(i * 2.4) * 0.15, 0.17, Math.sin(i * 2.4) * 0.13]), ...(cut > 0 ? ([[ball(0.42, 1.1, 0.5, 0.25), skin, 0, 0.14, -0.27]] as Part[]) : []), ...(cut > 1 ? ([[ball(0.42, 1.1, 0.5, 0.25), skin, 0, 0.14, 0.27]] as Part[]) : [])])
    else if (what === 'flour') g = solid([[ball(0.36, 1.25, 0.62, 0.72), skin, 0, 0.2], ...Array.from({ length: 9 }, (_, i): Part => [ball(0.085), skin, -0.44 + i * 0.11, 0.17, 0.27 - Math.abs(i - 4) * 0.045]), [ball(0.1, 1.4, 0.4, 1), stuff, 0.05, 0.4]])
    else g = solid([[rod(0.21, 0.72, 18), skin, 0, 0.21, 0, 0, 0, Math.PI / 2], [ball(0.21, 0.5, 1, 1), tinted('#a9c47c', state), 0.36, 0.21], [ball(0.21, 0.5, 1, 1), tinted('#a9c47c', state), -0.36, 0.21], [ball(0.12, 0.5, 1, 1), stuff, 0.44, 0.21], [box(0.62, 0.03, 0.05), tinted('#8fb364', state), 0, 0.42]])
  } else if (cut === -2) g = solid([[ball(0.42, 1.05, 0.28, 0.9), tinted(FLESH[what], state), 0, 0.1]])
  else if (cut === -1 && what === 'millet') g = solid(Array.from({ length: 26 }, (_, i): Part => [ball(0.06), tinted(FLESH.millet, state), Math.cos(i * 2.4) * 0.4 * Math.sqrt(i / 26), 0.05 + (i % 3) * 0.03, Math.sin(i * 2.4) * 0.4 * Math.sqrt(i / 26)]))
  else if (cut === -1 && what !== 'egg') g = solid(puddle(tinted(FLESH[what], state), what === 'milk' ? 0.34 : 0.38))
  else if (what === 'egg' && cut < 0) g = solid([[ball(0.36, 1.1, 0.14, 0.95), tinted('#fffaf0', state), 0, 0.04], [ball(0.13, 1, 0.6, 1), state === 'burnt' ? '#241a18' : '#f5b133', 0.03, 0.09]])
  else if (cut <= 0) g = solid(FOOD[what]().map(([geometry, color, ...at]): Part => [geometry, tinted(color, state), ...at]))
  else g = solid(cut === 1 ? chunks(4, 0.27, 0.26) : cut === 2 ? chunks(8, 0.2, 0.32) : chunks(13, 0.15, 0.36), 0.5)
  made.set(id, g)
  return g
}
