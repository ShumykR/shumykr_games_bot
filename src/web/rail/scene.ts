/** The wooden railway on a carpet. Draws a ride as it is at a moment, and knows nothing of what may be done in it. */
import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, ColorManagement, CylinderGeometry, DirectionalLight, DodecahedronGeometry, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Group, HemisphereLight, InstancedMesh,
  LinearSRGBColorSpace, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, PerspectiveCamera, Plane, PlaneGeometry, Quaternion, Raycaster, RepeatWrapping, RingGeometry, Scene, Shape, SphereGeometry, Sprite,
  SpriteMaterial, Vector2, Vector3, WebGLRenderer, Euler,
} from 'three'
import { key, WIDE, type Cell, type TownId } from '../../rail/field'
import { CAR, openEnds, speedOf, thing, wagon, type Load, type Ride, type RideEvent } from '../../rail/ride'
import { lacks } from './hint'

// The colours are those of painted wood: they are meant as written, without a conversion for light.
ColorManagement.enabled = false
const BEECH = '#efcd96'
const DARK = '#7a4522'
const RED = '#d2402f'
const INK = '#2f2a35'
const SUN = '#f0bd55'
const CREAM = '#f7ead2'
const LOG = '#a8622f'
const IRON = '#9fb0c0'
const SKIN = '#f3cda0'
/** The marks of each player: a colour and the number of corners. */
export const MARKS = [['#ffe08a', 4], ['#ff9468', 3], ['#a5e0ff', 24], ['#d9b0ff', 6], ['#b4f08c', 5], ['#ffb3d1', 8]] as const
const CARPET: Record<TownId, [ground: string, light: string, dark: string, core: string, edge: string]> = {
  rivne: ['#2b6f74', '#377f82', '#215c64', '#459292', '#a63a33'],
  zhytomyr: ['#6b4a68', '#7b5776', '#583b57', '#93698a', '#2f6f70'],
}
const TAU = Math.PI * 2
const X = (x: number) => x - (WIDE - 1) / 2
const Z = (y: number) => -y

type Part = [geometry: BufferGeometry, color: string, x?: number, y?: number, z?: number, rx?: number, ry?: number, rz?: number]
const box = (a: number, b: number, c: number) => new BoxGeometry(a, b, c)
const rod = (top: number, bottom: number, high: number, sides = 12) => new CylinderGeometry(top, bottom, high, sides)
const ball = (r: number) => new SphereGeometry(r, 14, 10)
const PAINT = new MeshLambertMaterial({ vertexColors: true })

/** Simple solids become one, each of its colour. */
function wood(parts: readonly Part[]): BufferGeometry {
  const [position, normal, color]: number[][] = [[], [], []]
  for (const [geometry, look, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0] of parts) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone()
    g.applyMatrix4(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz)), new Vector3(1, 1, 1)))
    // Arrays of thousands: too many for a call with spread arguments in some browsers.
    for (const v of g.attributes.position.array) position.push(v)
    for (const v of g.attributes.normal.array) normal.push(v)
    const c = new Color(look)
    for (let i = 0; i < g.attributes.position.count; i++) color.push(c.r, c.g, c.b)
  }
  const all = new BufferGeometry()
  all.setAttribute('position', new Float32BufferAttribute(position, 3))
  all.setAttribute('normal', new Float32BufferAttribute(normal, 3))
  all.setAttribute('color', new Float32BufferAttribute(color, 3))
  return all
}
function solid(up: Object3D, parts: readonly Part[] | BufferGeometry, x = 0, y = 0, z = 0): Mesh {
  const mesh = new Mesh(parts instanceof BufferGeometry ? parts : wood(parts), PAINT)
  mesh.position.set(x, y, z)
  mesh.castShadow = mesh.receiveShadow = true
  up.add(mesh)
  return mesh
}
function canvas(w: number, h: number, draw: (q: CanvasRenderingContext2D) => void): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d')!)
  const texture = new CanvasTexture(c)
  texture.anisotropy = 4
  return texture
}
/** The same every time for a cell, so that nothing jumps. */
const lot = (x: number, y: number) => {
  const s = Math.sin(x * 12.9 + y * 78.2) * 43758.5
  return s - Math.floor(s)
}

// ---------- What lies on the carpet

const arc = (r: number, w: number, high: number) => {
  const s = new Shape()
  s.absarc(0, 0, r + w, 0, Math.PI / 2, false)
  s.absarc(0, 0, r - w, Math.PI / 2, 0, true)
  return new ExtrudeGeometry(s, { depth: high, bevelEnabled: false, curveSegments: 10 }).rotateX(-Math.PI / 2)
}
const TREE = () => wood([[rod(0.09, 0.11, 0.3, 8), DARK, 0, 0.15], [rod(0.06, 0.4, 0.5), '#5f9b3e', 0, 0.5], [rod(0.02, 0.3, 0.5), '#79b64f', 0, 0.84], [ball(0.06), RED, 0, 1.11]])
/** Iron shows in the stones, so that one knows what they are for. */
const ROCK = () => wood([
  [new DodecahedronGeometry(0.34), '#7c8797', 0, 0.2, 0, 0, 0.4, 0.3], [new DodecahedronGeometry(0.2), '#929daa', 0.24, 0.14, 0.2, 0, 1, 0.4],
  [box(0.2, 0.1, 0.12), '#d5e2ec', -0.08, 0.5, 0.06, 0.2, 0.5, 0.2], [box(0.15, 0.09, 0.1), '#d5e2ec', 0.1, 0.37, 0.24, 0.5, -0.4, 0], [box(0.12, 0.08, 0.1), '#b9cad8', -0.26, 0.28, 0.16, 0.3, 0.9, 0],
])
const RAIL = () => wood([[box(0.62, 0.09, 0.97), BEECH, 0, 0.045], [box(0.07, 0.03, 0.97), DARK, -0.17, 0.1], [box(0.07, 0.03, 0.97), DARK, 0.17, 0.1], ...[-0.3, 0, 0.3].map((z): Part => [box(0.72, 0.05, 0.13), '#c98f4f', 0, 0.025, z])])
const CURVE = () => wood([[arc(0.5, 0.31, 0.09), BEECH], [arc(0.33, 0.035, 0.115), DARK], [arc(0.67, 0.035, 0.115), DARK]])
const LOGS = wood([[rod(0.085, 0.085, 0.44, 10), LOG, 0, 0, 0, 0, 0, Math.PI / 2], [rod(0.086, 0.086, 0.02, 10), BEECH, 0.215, 0, 0, 0, 0, Math.PI / 2], [rod(0.086, 0.086, 0.02, 10), BEECH, -0.215, 0, 0, 0, 0, Math.PI / 2]])
const INGOT = wood([[box(0.32, 0.1, 0.18), IRON, 0, 0, 0], [box(0.24, 0.04, 0.12), '#d5e2ec', 0, 0.06, 0]])
const SPARE = wood([[box(0.36, 0.05, 0.5), BEECH], [box(0.045, 0.025, 0.5), DARK, -0.1, 0.035], [box(0.045, 0.025, 0.5), DARK, 0.1, 0.035]])
const LOADS: Record<Load, BufferGeometry> = { wood: LOGS, iron: INGOT, rail: SPARE }
const PLANKS = () => wood([-0.36, -0.12, 0.12, 0.36].map((z): Part => [box(0.98, 0.07, 0.2), '#c98f4f', 0, 0.045, z]))
const BOG = () => wood([[rod(0.47, 0.49, 0.03, 9), '#31493a', 0, 0.015], [rod(0.3, 0.3, 0.012, 9), '#4d6a48', 0.08, 0.035, 0.05], ...[[-0.2, -0.2], [-0.13, -0.28], [0.25, 0.2]].flatMap(([x, z]): Part[] => [[rod(0.012, 0.012, 0.32, 5), '#7f9a4c', x, 0.18, z, 0.1, 0, 0.1], [rod(0.03, 0.03, 0.1, 6), DARK, x - 0.015, 0.34, z + 0.015]])])
const HOUSE = () => wood([
  [box(0.84, 0.8, 1.7), CREAM, 0, 0.4], [rod(0.02, 0.78, 0.6, 4), RED, 0, 1.1, 0.42, 0, Math.PI / 4], [rod(0.02, 0.78, 0.6, 4), '#3b7f8a', 0, 1.1, -0.42, 0, Math.PI / 4], [box(0.3, 0.46, 0.04), DARK, 0, 0.23, 0.86],
  ...[-0.5, 0.05, 0.55].flatMap((z) => [-1, 1].map((s): Part => [box(0.04, 0.24, 0.24), SUN, s * 0.42, 0.5, z])),
])
const COW = () => wood([
  [box(0.34, 0.28, 0.55), CREAM, 0, 0.34], [box(0.35, 0.16, 0.2), '#4a3026', 0, 0.4, 0.08], [box(0.24, 0.24, 0.22), CREAM, 0, 0.5, -0.35], [box(0.2, 0.1, 0.06), '#e9a08e', 0, 0.43, -0.47],
  [rod(0.01, 0.04, 0.12, 6), DARK, -0.1, 0.67, -0.35], [rod(0.01, 0.04, 0.12, 6), DARK, 0.1, 0.67, -0.35], ...[-0.11, 0.11].flatMap((x) => [-0.19, 0.19].map((z): Part => [rod(0.05, 0.05, 0.22, 8), '#4a3026', x, 0.11, z])),
])

function carpet(town: TownId, long: number): Mesh {
  const [ground, light, dark, core, edge] = CARPET[town]
  const map = canvas(608, 512, (q) => {
    q.fillStyle = ground
    q.fillRect(0, 0, 608, 512)
    const stepped = (x: number, y: number, r: number, color: string) => {
      q.fillStyle = color
      for (let i = -r; i <= r; i++) {
        const w = (r - Math.abs(i)) * 8 + 8
        q.fillRect(x - w, y + i * 8, w * 2, 8)
      }
    }
    for (let y = 0; y < 3; y++)
      for (let x = 0; x < 3; x++) for (const [r, color] of [[9, light], [6, dark], [3, core]] as const) stepped(112 + x * 192, y * 256 + (x % 2 ? 128 : 0), r, color)
    for (const x of [0, 588]) {
      q.fillStyle = edge
      q.fillRect(x, 0, 20, 512)
      q.fillStyle = SUN
      for (let y = 0; y < 512; y += 32) {
        q.fillRect(x + 7, y + 8, 6, 16)
        q.fillRect(x + 3, y + 12, 14, 8)
      }
    }
    q.globalAlpha = 0.08
    for (let y = 0; y < 512; y += 4) {
      q.fillStyle = y % 8 ? '#000' : '#fff'
      q.fillRect(0, y, 608, 2)
    }
  })
  map.wrapT = RepeatWrapping
  map.repeat.y = long / 8
  const mesh = new Mesh(new PlaneGeometry(9.5, long).rotateX(-Math.PI / 2), new MeshLambertMaterial({ map }))
  mesh.receiveShadow = true
  return mesh
}
function boards(): Mesh {
  const map = canvas(256, 256, (q) => {
    for (let i = 0; i < 4; i++) {
      q.fillStyle = ['#a56a3d', '#98603a', '#ad7244', '#9c643c'][i]
      q.fillRect(i * 64, 0, 62, 256)
      q.fillStyle = '#6a3f22'
      q.fillRect(i * 64 + 62, 0, 2, 256)
      q.fillRect(i * 64, (i * 90) % 256, 62, 2)
    }
  })
  map.wrapS = map.wrapT = RepeatWrapping
  map.repeat.set(10, 30)
  const mesh = new Mesh(new PlaneGeometry(40, 120).rotateX(-Math.PI / 2), new MeshLambertMaterial({ map }))
  mesh.receiveShadow = true
  return mesh
}

// ---------- The dolls: people of painted wood, each of a trade

interface Look { shirt: string; belt: string; legs: string; sleeve: string; hair: string; skirt?: boolean; beard?: boolean; head: Part[]; more?: Part[] }
const stitches = (y: number, z: number): Part[] => [-0.05, 0, 0.05].map((x) => [box(0.028, 0.028, 0.012), RED, x, y, z])
/** In the order of the seats. The face looks at -z. */
const LOOKS: Look[] = [
  // A girl in an embroidered shirt, with braids and a wreath.
  { shirt: CREAM, sleeve: CREAM, belt: RED, legs: '#b8322a', hair: '#8a4b22', skirt: true, head: [
    ...Array.from({ length: 9 }, (_, i): Part => [ball(0.045), [RED, SUN, CREAM][i % 3], Math.sin((i / 9) * TAU) * 0.165, 0.12, Math.cos((i / 9) * TAU) * 0.165]),
    ...[-1, 1].flatMap((s) => [0, 1, 2].map((i): Part => [ball(0.045 - i * 0.006), '#8a4b22', s * 0.16, -0.04 - i * 0.07, 0.09])), [ball(0.03), RED, -0.16, -0.24, 0.09], [ball(0.03), RED, 0.16, -0.24, 0.09],
  ], more: [...stitches(0.2, -0.135), ...stitches(0.13, -0.14)] },
  // A master with a straw hat and a moustache.
  { shirt: '#7a4a2b', sleeve: CREAM, belt: '#3b2a20', legs: '#3f6b8f', hair: '#5b3a22', beard: true, head: [[rod(0.3, 0.3, 0.03, 18), '#ecc868', 0, 0.13], [rod(0.13, 0.17, 0.14), '#ecc868', 0, 0.2], [rod(0.175, 0.178, 0.04), RED, 0, 0.155]] },
  // An engine driver.
  { shirt: '#2f5f9e', sleeve: '#d9654a', belt: SUN, legs: '#2f5f9e', hair: '#2d2320', head: [[rod(0.19, 0.17, 0.11), '#23395f', 0, 0.17], [box(0.2, 0.025, 0.12), INK, 0, 0.12, -0.19], [box(0.06, 0.05, 0.02), SUN, 0, 0.18, -0.18]] },
  // A miner with a lamp.
  { shirt: '#6e7a86', sleeve: '#6e7a86', belt: '#e07a2c', legs: '#4c5560', hair: '#a7a7a7', beard: true, head: [[ball(0.19), '#f2b632', 0, 0.09], [rod(0.22, 0.22, 0.025, 16), '#f2b632', 0, 0.08], [rod(0.05, 0.05, 0.06), CREAM, 0, 0.16, -0.18, Math.PI / 2]] },
  // An aunt in a kerchief and an apron.
  { shirt: '#4c9a5b', sleeve: CREAM, belt: SUN, legs: '#3f7f4c', hair: '#c9762c', skirt: true, head: [[ball(0.185), '#7d4fa0', 0, 0.045, 0.03], [rod(0.01, 0.07, 0.14, 6), '#7d4fa0', 0, -0.13, 0.16, 0.6]], more: [[box(0.2, 0.26, 0.02), CREAM, 0, -0.02, -0.17]] },
  // A highlander in a sheepskin and a fur hat.
  { shirt: '#f3e6cf', sleeve: CREAM, belt: '#8e2b23', legs: '#c9a06a', hair: '#1f1a18', beard: true, head: [[rod(0.16, 0.19, 0.17, 14), '#33291f', 0, 0.19]], more: [[box(0.03, 0.26, 0.012), '#8e2b23', -0.06, 0.1, -0.14], [box(0.03, 0.26, 0.012), '#8e2b23', 0.06, 0.1, -0.14]] },
]
class Doll {
  readonly group = new Group()
  private readonly body = new Group()
  private readonly legs: Mesh[]
  private readonly arms: Mesh[]
  private readonly axe: Mesh
  private readonly pick: Mesh
  private readonly load: Mesh[]
  private readonly ring: Mesh
  private turned = 0

  constructor(up: Object3D, seat: number) {
    const k = LOOKS[seat % LOOKS.length]
    const { group, body } = this
    group.scale.setScalar(1.45)
    group.add(body)
    this.legs = [-1, 1].map((s) => solid(group, [[rod(0.06, 0.055, 0.22, 10), k.skirt ? SKIN : k.legs, 0, -0.1], [box(0.11, 0.07, 0.17), '#4a2d1b', 0, -0.215, -0.025]], s * 0.08, 0.25))
    solid(body, [
      k.skirt ? [rod(0.13, 0.23, 0.24, 16), k.legs, 0, 0.32] : [rod(0.15, 0.155, 0.12, 14), k.legs, 0, 0.29], [rod(0.11, 0.15, 0.27, 14), k.shirt, 0, 0.47], [rod(0.152, 0.152, 0.045, 14), k.belt, 0, 0.36],
      ...(k.more ?? []).map(([g, c, x = 0, y = 0, z = 0, ...turn]): Part => [g, c, x, y + 0.37, z, ...turn]),
      // The basket on the back holds what they carry.
      [rod(0.16, 0.13, 0.2, 10), '#b9813f', 0, 0.45, 0.24], [rod(0.17, 0.17, 0.03, 10), '#8a5a28', 0, 0.55, 0.24], [box(0.03, 0.24, 0.02), '#8a5a28', -0.08, 0.5, -0.125], [box(0.03, 0.24, 0.02), '#8a5a28', 0.08, 0.5, -0.125],
    ])
    solid(body, [
      [ball(0.17), SKIN], [new SphereGeometry(0.178, 14, 8, 0, TAU, 0, 1.45), k.hair, 0, 0.012, 0.022, 0.35], [ball(0.03), '#e8ab7c', 0, -0.015, -0.17],
      ...[-1, 1].flatMap((s): Part[] => [[ball(0.024), INK, s * 0.065, 0.03, -0.155], [ball(0.03), '#eb9a7d', s * 0.11, -0.04, -0.125]]),
      ...(k.beard ? [-1, 1].map((s): Part => [rod(0.012, 0.03, 0.12, 8), k.hair, s * 0.055, -0.06, -0.165, 0, 0, s * 1.15]) : [[box(0.06, 0.014, 0.01), '#b34a35', 0, -0.075, -0.153] as Part]), ...k.head,
    ], 0, 0.76)
    this.arms = [-1, 1].map((s) => solid(body, [[rod(0.045, 0.05, 0.2, 10), k.sleeve, 0, -0.09], [rod(0.052, 0.052, 0.025, 10), RED, 0, -0.165], [ball(0.048), SKIN, 0, -0.21]], s * 0.165, 0.57))
    const handle: Part = [rod(0.018, 0.018, 0.4, 7), DARK, 0, -0.2, -0.16, Math.PI / 2]
    this.axe = solid(this.arms[1], [handle, [box(0.03, 0.16, 0.12), '#cfd9e2', 0, -0.24, -0.33]])
    this.pick = solid(this.arms[1], [handle, [rod(0.012, 0.03, 0.2, 6), '#7d8894', 0, -0.29, -0.33, 0.25], [rod(0.03, 0.012, 0.2, 6), '#7d8894', 0, -0.11, -0.33, -0.25]])
    this.load = Array.from({ length: 5 }, () => solid(body, LOGS))
    this.ring = new Mesh(new RingGeometry(0.29, 0.35, 30).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: MARKS[0][0] }))
    this.ring.position.y = 0.03
    group.add(this.ring)
    up.add(group)
  }

  show(r: Ride, seat: number, now: number, took: number, mine: boolean, calm: boolean): void {
    const u = r.units[seat]
    const walks = !u.works && now < u.until && (u.x !== u.from[0] || u.y !== u.from[1])
    const p = walks ? Math.max(0, (now - u.at) / (u.until - u.at)) : 1
    const [x, y] = [u.from[0] + (u.x - u.from[0]) * p, u.from[1] + (u.y - u.from[1]) * p]
    const job = u.jobs[0]
    // On a car of the train one stands higher.
    this.group.position.set(X(x), 0, Z(y))
    let to = walks ? [u.x - u.from[0], u.y - u.from[1]] : u.works && job && (job.x !== u.x || job.y !== u.y) ? [job.x - u.x, job.y - u.y] : null
    // Nothing to do: it turns its face to the one who looks.
    if (!to && !u.jobs.length && now > u.until + 0.5) to = [0, -1]
    if (to) {
      let turn = Math.atan2(-to[0], to[1]) - this.turned
      turn -= Math.round(turn / TAU) * TAU
      this.turned += turn * Math.min(1, took * 14)
    }
    this.group.rotation.y = this.turned
    const stride = walks && !calm ? Math.sin((now - u.at + (u.x + u.y) * 0.5) * 15) : 0
    this.legs.forEach((leg, i) => (leg.rotation.x = stride * (i ? -0.75 : 0.75)))
    this.body.position.y = walks && !calm ? Math.abs(stride) * 0.05 : calm ? 0 : Math.sin(now * 2.4 + seat) * 0.008
    this.body.rotation.x = walks ? -0.1 : 0
    const cuts = u.works && (job?.k === 'cut' || job?.k === 'take')
    const strokes = cuts && !calm ? Math.sin(((now - u.at) / 0.25) * TAU) : 0
    this.axe.visible = cuts && !(job.k === 'cut' && thing(r, job.x, job.y) === 'rock')
    this.pick.visible = cuts && !this.axe.visible
    const busy = u.works && !cuts
    this.arms[1].rotation.x = cuts ? 1.5 + strokes * 0.85 : busy ? 1.2 + (calm ? 0 : Math.sin(now * 14) * 0.25) : -stride * 0.8
    this.arms[0].rotation.x = busy ? 1.2 - (calm ? 0 : Math.sin(now * 14) * 0.25) : stride * 0.8
    if (cuts) this.body.rotation.x = -0.12 - strokes * 0.12
    this.load.forEach((m, i) => {
      m.visible = i < u.n && !!u.hand
      if (!m.visible) return
      m.geometry = LOADS[u.hand!]
      m.position.set(0, 0.62 + i * (u.hand === 'rail' ? 0.08 : u.hand === 'iron' ? 0.12 : 0.15), 0.25)
      m.rotation.y = u.hand === 'rail' ? Math.PI / 2 : (i % 2) * 0.25
    })
    this.ring.visible = mine
  }
}

// ---------- The train

const WHEELS = [-0.27, 0.27].flatMap((x) => [-0.26, 0.26].map((z): Part => [rod(0.13, 0.13, 0.08), DARK, x, 0.22, z, 0, 0, Math.PI / 2]))
class Train {
  readonly cars: Group[]
  private readonly stock: Record<Load, Mesh[]>
  private readonly piston: Mesh
  private readonly feed: Mesh[]
  private readonly fresh: Mesh

  constructor(up: Object3D) {
    this.cars = [0, 1, 2].map(() => {
      const g = new Group()
      up.add(g)
      return g
    })
    const [engine, shop, rack] = this.cars
    solid(engine, [
      ...WHEELS, [box(0.5, 0.16, 0.92), INK, 0, 0.32], [rod(0.2, 0.2, 0.55, 16), RED, 0, 0.55, -0.16, Math.PI / 2], [box(0.46, 0.5, 0.32), RED, 0, 0.62, 0.28], [box(0.56, 0.07, 0.42), SUN, 0, 0.9, 0.28], [rod(0.1, 0.06, 0.26), INK, 0, 0.84, -0.3],
      [ball(0.08), SUN, 0, 0.77, -0.06], [rod(0.13, 0.13, 0.05), SUN, 0, 0.55, -0.45, Math.PI / 2], [box(0.3, 0.2, 0.02), '#bfe3ea', 0, 0.7, 0.115], [box(0.5, 0.06, 0.1), DARK, 0, 0.24, -0.5],
    ])
    // The workshop: logs in front, ingots behind, and the press between them.
    solid(shop, [
      ...WHEELS, [box(0.64, 0.1, 0.98), DARK, 0, 0.33], ...[-1, 1].map((s): Part => [box(0.05, 0.2, 0.98), SUN, s * 0.31, 0.45]), ...[-0.47, -0.15, 0.15, 0.47].map((z): Part => [box(0.6, 0.2, 0.04), SUN, 0, 0.45, z]),
      [box(0.1, 0.62, 0.12), RED, -0.25, 0.68], [box(0.1, 0.62, 0.12), RED, 0.25, 0.68], [box(0.62, 0.1, 0.16), RED, 0, 1.02],
    ])
    this.piston = solid(shop, [[box(0.34, 0.12, 0.2), INK], [rod(0.05, 0.05, 0.3), IRON, 0, 0.18]])
    solid(rack, [...WHEELS, [box(0.64, 0.1, 0.98), DARK, 0, 0.33], ...[-0.42, 0.42].flatMap((z) => [-0.28, 0.28].map((x): Part => [rod(0.03, 0.03, 0.62, 8), '#3b7f8a', x, 0.66, z])), [box(0.58, 0.05, 0.05), '#3b7f8a', 0, 0.42, -0.42], [box(0.58, 0.05, 0.05), '#3b7f8a', 0, 0.42, 0.42]])
    const pile = (car: Group, load: Load, n: number, put: (m: Mesh, i: number) => void) =>
      Array.from({ length: n }, (_, i) => {
        const m = solid(car, LOADS[load])
        put(m, i)
        return m
      })
    this.stock = {
      wood: pile(shop, 'wood', 6, (m, i) => m.position.set(0, 0.5 + (i >> 1) * 0.15, -0.38 + (i % 2) * 0.15)),
      iron: pile(shop, 'iron', 6, (m, i) => m.position.set(0, 0.46 + i * 0.11, 0.31)),
      rail: pile(rack, 'rail', 9, (m, i) => {
        m.position.set(0, 0.44 + i * 0.09, 0)
        m.scale.set(1.25, 1.2, 1.35)
      }),
    }
    this.feed = [solid(shop, LOGS), solid(shop, INGOT)]
    this.fresh = solid(shop, SPARE)
  }

  show(r: Ride, now: number, s: number, fallen: number, calm: boolean): void {
    const goes = r.down === null && now >= r.waits && r.phase === 'ride'
    this.cars.forEach((car, i) => {
      const [x, y, turn] = along(r, s - i * CAR)
      car.position.set(X(x), 0.1 + (goes && !calm ? Math.abs(Math.sin(now * 9 + i)) * 0.012 : 0), Z(y))
      car.rotation.set(0, turn, 0)
      const q = Math.max(0, Math.min(1, fallen * 1.6 - i * 0.12)) * (1 - Math.min(1, r.down ?? 0) * 0.75)
      if (!q) return
      car.position.x += Math.sin(turn + 2 + i) * q * 0.4
      car.position.y += (fallen < 1 ? Math.sin(q * Math.PI) * 0.6 : 0) + q * 0.18
      car.rotation.z = q * (1.4 - i * 0.25) * (i % 2 ? -1 : 1)
      car.rotation.y += q * 0.4
    })
    for (const load of ['wood', 'iron', 'rail'] as const) this.stock[load].forEach((m, i) => (m.visible = i < r.stock[load]))
    // How a rail is made: a log and an ingot slide under the press, it comes down, and a rail slides out.
    const m = r.make
    this.piston.position.set(0, 0.86 - (m > 0.35 && m < 0.75 ? (calm ? 0.25 : Math.abs(Math.sin(((m - 0.35) / 0.4) * Math.PI * 3)) * 0.3) : 0), 0)
    this.feed.forEach((f, i) => {
      f.visible = m > 0 && m < 0.7
      f.position.set(0, i ? 0.52 : 0.43, (i ? 0.31 : -0.31) * (1 - Math.min(1, m / 0.32)))
      f.scale.setScalar(0.9)
    })
    this.fresh.visible = m >= 0.7
    this.fresh.position.set(0, 0.5 + (m - 0.7) * 0.6, (m - 0.7) * 2.6)
  }
}
/** The way of the track through its rail number i: the side it comes from and the side it goes to. */
function bend(r: Ride, i: number): [Cell, Cell] {
  const [p, a, n] = [r.track[i - 1], r.track[i], r.track[i + 1]]
  const d: Cell = p ? [a[0] - p[0], a[1] - p[1]] : [0, 1]
  return [d, n ? [n[0] - a[0], n[1] - a[1]] : d]
}
/** The place on the track at so many rails from its beginning, and where one looks there. */
function along(r: Ride, s: number): [x: number, y: number, turn: number] {
  const i = Math.max(0, Math.min(r.track.length - 1, Math.floor(s)))
  const f = Math.min(1.2, s - i)
  const [x, y] = r.track[i]
  const [d, n] = bend(r, i)
  const from = Math.atan2(-d[0], d[1])
  if (d[0] === n[0] && d[1] === n[1]) return [x + d[0] * (f - 0.5), y + d[1] * (f - 0.5), from]
  const part = Math.min(1, f)
  const [u, v] = [0.5 * (1 - Math.cos((part * Math.PI) / 2)), 0.5 * Math.sin((part * Math.PI) / 2)]
  let turn = Math.atan2(-n[0], n[1]) - from
  turn -= Math.round(turn / TAU) * TAU
  return [x - d[0] / 2 + d[0] * v + n[0] * u, y - d[1] / 2 + d[1] * v + n[1] * u, from + turn * part]
}

// ---------- The cat

const FUR = '#e8944a'
const STRIPE = '#bd6630'
class Cat {
  private readonly group = new Group()
  private readonly body: Group
  private readonly legs: Mesh[]
  private readonly tail: Mesh[]
  private gone: { x: number; y: number; at: number } | null = null

  constructor(up: Object3D) {
    this.body = new Group()
    this.group.add(this.body)
    solid(this.body, [
      [new SphereGeometry(0.62, 20, 14), FUR, 0, 0.45], [new SphereGeometry(0.6, 20, 14), FUR, -0.62, 0.45, 0.04], [new SphereGeometry(0.52, 20, 14), FUR, 0.62, 0.42],
      ...[-0.95, -0.55, -0.15, 0.25].map((x): Part => [new CylinderGeometry(0.6 - Math.abs(x + 0.3) * 0.12, 0.6 - Math.abs(x + 0.3) * 0.12, 0.1, 20, 1, true, -1, 2), STRIPE, x, 0.47, 0, 0, 0, Math.PI / 2]),
      [new SphereGeometry(0.42, 20, 14), FUR, 1.25, 0.56, 0.12], [rod(0.01, 0.15, 0.28, 4), STRIPE, 1.05, 0.96, 0.08, 0, 0.7], [rod(0.01, 0.15, 0.28, 4), STRIPE, 1.45, 0.96, 0.08, 0, 0.7],
      [new SphereGeometry(0.17, 12, 10), CREAM, 1.25, 0.46, 0.47], [ball(0.045), '#dc7480', 1.25, 0.54, 0.62], ...[1.09, 1.41].map((x): Part => [box(0.15, 0.03, 0.03), INK, x, 0.66, 0.5]),
      ...[-1, 1].flatMap((s) => [-0.04, 0.04].map((y): Part => [box(0.3, 0.012, 0.012), CREAM, 1.25 + s * 0.3, 0.47 + y, 0.5, 0, 0, s * y * 3])),
    ])
    this.legs = [-0.85, -0.45, 0.45, 0.8].map((x, i) => solid(this.group, [[rod(0.12, 0.1, 0.6), i % 2 ? FUR : STRIPE, 0, -0.25], [ball(0.13), CREAM, 0, -0.52, 0.03]], x, 0.6, i % 2 ? 0.25 : -0.25))
    solid(this.body, [[rod(0.12, 0.12, 0.7), CREAM, 0.6, 0.13, 0.55, 0, 0, Math.PI / 2], [rod(0.12, 0.12, 0.6), CREAM, -0.6, 0.13, 0.58, 0, 0, Math.PI / 2]])
    this.tail = Array.from({ length: 7 }, (_, i) => solid(this.body, [[ball(0.14 - i * 0.006), i > 4 ? STRIPE : FUR]]))
    up.add(this.group)
  }

  leaves(x: number, y: number, now: number): void {
    this.gone = { x, y, at: now }
  }

  show(r: Ride, now: number, calm: boolean): void {
    const c = r.cat
    if (c) this.gone = null
    const off = this.gone && now - this.gone.at < 3 ? this.gone : null
    this.group.visible = !!c || !!off
    if (!c && !off) return
    // It walks in from the left for the last seconds of its coming, and goes on to the right.
    const walk = c ? Math.max(0, Math.min(1, (c.comes - now) / 3)) : -Math.min(1, (now - off!.at) / 3)
    const { x, y } = (c ?? off)!
    this.group.visible = Math.abs(walk) < 1
    this.group.position.set(X(x + 1.4) - walk * 9, 0, Z(y))
    const up = walk && !calm ? 1 : 0
    this.body.position.y = up * 0.35
    this.body.scale.y = walk || calm ? 1 : 1 + Math.sin(now * 2.2) * 0.03
    this.legs.forEach((leg, i) => {
      leg.visible = !!up
      leg.rotation.z = Math.sin(now * 9 + (i % 3) * Math.PI) * 0.5
    })
    this.tail.forEach((t, i) => t.position.set(-1.15 - i * 0.16, 0.25 + (up ? i * 0.12 : 0), 0.15 + i * i * 0.022 + (calm ? 0 : Math.sin(now * 2 + i * 0.5) * i * 0.03)))
  }
}

// ---------- Signs in the air and on the ground

type Icon = Load
/** One set of small pictures for the field and for the panels. */
export function icon(q: CanvasRenderingContext2D, what: Icon, x: number, y: number, size: number): void {
  q.save()
  q.translate(x, y)
  q.scale(size / 24, size / 24)
  q.lineWidth = 2
  q.lineJoin = 'round'
  q.strokeStyle = '#3a2015'
  if (what === 'wood') {
    q.fillStyle = LOG
    q.beginPath()
    q.roundRect(-11, -6, 22, 12, 6)
    q.fill()
    q.stroke()
    q.fillStyle = BEECH
    q.beginPath()
    q.ellipse(6.5, 0, 3, 4, 0, 0, TAU)
    q.fill()
  } else if (what === 'iron') {
    q.fillStyle = IRON
    q.fill(new Path2D('M-10 6l4 -12h12l4 12z'))
    q.stroke(new Path2D('M-10 6l4 -12h12l4 12z'))
  } else {
    q.strokeStyle = '#c98f4f'
    q.lineWidth = 4
    q.stroke(new Path2D('M-10 -7h20M-10 0h20M-10 7h20'))
    q.strokeStyle = '#3a2015'
    q.lineWidth = 2.5
    q.stroke(new Path2D('M-4.500 -11v22M4.500 -11v22'))
  }
  q.restore()
}
const FONT = "'Balsamiq Sans', sans-serif"
const labels = new Map<string, CanvasTexture>()
/** A plank with words and a small picture. */
function label(text: string, what: Icon | null, paper = CREAM): CanvasTexture {
  const id = text + what + paper
  let map = labels.get(id)
  if (!map)
    labels.set(id, (map = canvas(256, 96, (q) => {
      q.font = `700 54px ${FONT}`
      const wide = q.measureText(text).width
      const all = wide + (what ? 70 : 0)
      q.fillStyle = paper
      q.beginPath()
      q.roundRect(128 - all / 2 - 18, 8, all + 36, 80, 22)
      q.fill()
      q.lineWidth = 5
      q.strokeStyle = '#3a2015'
      q.stroke()
      q.fillStyle = '#3a2015'
      q.textBaseline = 'middle'
      q.fillText(text, 128 - all / 2, 51)
      if (what) icon(q, what, 128 + all / 2 - 28, 48, 54)
    })))
  return map
}
/** One's own marks are yellow squares with numbers, so the doll that has them elsewhere takes the mark of this player. */
const markOf = (i: number, me: number) => (i === me ? 0 : i === 0 && me > 0 ? me : i)
/** The name of a player, in the colour of their marks; pale and dashed while the computer leads the doll. */
const tag = (name: string, color: string, led: boolean) =>
  canvas(256, 64, (q) => {
    let size = 38
    do q.font = `700 ${size}px ${FONT}`
    while (q.measureText(name).width > 212 && --size > 24)
    let text = name
    while (q.measureText(text).width > 212) text = `${text.slice(0, -2)}…`
    const wide = q.measureText(text).width
    q.globalAlpha = led ? 0.72 : 1
    q.fillStyle = '#3a2015'
    q.strokeStyle = color
    q.lineWidth = 5
    if (led) q.setLineDash([12, 9])
    q.beginPath()
    q.roundRect(128 - wide / 2 - 14, 6, wide + 28, 52, 16)
    q.fill()
    q.stroke()
    q.fillStyle = CREAM
    q.textBaseline = 'middle'
    q.fillText(text, 128 - wide / 2, 34)
  })
/** What the wagon lacks for a rail: the pieces it has are filled, the others empty and marked. */
const need = (wood: boolean, iron: boolean) =>
  canvas(320, 124, (q) => {
    q.fillStyle = CREAM
    q.strokeStyle = '#3a2015'
    q.lineWidth = 6
    q.beginPath()
    q.roundRect(8, 8, 304, 108, 26)
    q.fill()
    q.stroke()
    for (const [what, x, has] of [['wood', 82, wood], ['iron', 238, iron]] as const) {
      q.globalAlpha = has ? 1 : 0.35
      icon(q, what, x, 62, 78)
      q.globalAlpha = 1
      q.font = `700 52px ${FONT}`
      q.textAlign = 'center'
      q.textBaseline = 'middle'
      q.fillStyle = has ? '#3f8a35' : RED
      q.fillText(has ? '✓' : '?', x + 34, 88)
    }
    q.fillStyle = '#3a2015'
    q.fillText('+', 160, 62)
  })
const sprite = (w: number, h: number) => {
  const s = new Sprite(new SpriteMaterial({ depthTest: false, transparent: true }))
  s.scale.set(w, h, 1)
  s.renderOrder = 20
  s.visible = false
  return s
}

interface Puff { mesh: Mesh; v: Vector3; life: number; heavy: number }
type Many = Record<'tree' | 'rock' | 'rail' | 'curve' | 'plank' | 'bog' | 'water' | 'wood' | 'iron' | 'ghost', InstancedMesh>

export class RailScene {
  private readonly renderer: WebGLRenderer
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(15, 1, 5, 160)
  private readonly sun = new DirectionalLight('#ffeccb', 1.9)
  private readonly floor = boards()
  private readonly rugs = new Group()
  private readonly houses = new Group()
  private readonly many: Many
  private readonly train: Train
  private readonly cat: Cat
  private dolls: Doll[] = []
  private cows: Mesh[] = []
  private tags: { name: Sprite; idle: Sprite; id: string }[] = []
  private readonly marks: Mesh[]
  private readonly theirs: Mesh[]
  private readonly open: Mesh[]
  private readonly needs: Sprite
  private readonly needMaps = new Map<string, CanvasTexture>()
  private readonly signs: { s: Sprite; from: Vector3; age: number }[] = []
  private puffs: Puff[] = []
  private readonly shakes = new Map<string, number>()
  private readonly o = new Object3D()
  private readonly tint = new Color()
  private seconds = 0
  private smoke = 0
  private fallen = 0
  private eye = 0
  private built = ''
  private frames = 0
  private slow = 0

  constructor(private readonly target: HTMLCanvasElement, private readonly calm: boolean) {
    this.renderer = new WebGLRenderer({ canvas: target, antialias: true })
    this.renderer.outputColorSpace = LinearSRGBColorSpace
    this.renderer.shadowMap.enabled = true
    const { scene, sun } = this
    scene.background = new Color('#7d4a2a')
    sun.castShadow = true
    sun.shadow.mapSize.set(1024, 1024)
    Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 11, bottom: -11, near: 1, far: 40 })
    sun.shadow.bias = -0.002
    sun.shadow.normalBias = 0.02
    scene.add(new HemisphereLight('#fff3dd', '#8a7466', 2), sun, sun.target, this.floor, this.rugs, this.houses)
    const herd = (geometry: BufferGeometry, n: number, material = PAINT) => {
      const m = new InstancedMesh(geometry, material, n)
      m.castShadow = m.receiveShadow = true
      m.frustumCulled = false
      m.count = 0
      scene.add(m)
      return m
    }
    const white = new BoxGeometry(1, 0.02, 1)
    this.many = {
      tree: herd(TREE(), 260), rock: herd(ROCK(), 260), rail: herd(RAIL(), 160), curve: herd(CURVE(), 90), plank: herd(PLANKS(), 40), bog: herd(BOG(), 90), wood: herd(LOGS, 60), iron: herd(INGOT, 60),
      water: herd(white, 60, new MeshLambertMaterial({ color: '#58a9d6' })), ghost: herd(RAIL(), 8, new MeshLambertMaterial({ color: '#ffe08a', transparent: true, opacity: 0.75 })),
    }
    this.many.water.castShadow = this.many.ghost.castShadow = false
    this.train = new Train(scene)
    this.cat = new Cat(scene)
    const flat = (geometry: BufferGeometry, material: MeshBasicMaterial) => {
      const m = new Mesh(geometry.rotateX(-Math.PI / 2), material)
      m.visible = false
      m.renderOrder = 10
      scene.add(m)
      return m
    }
    this.marks = Array.from({ length: 6 }, (_, i) => {
      const map = canvas(96, 96, (q) => {
        q.strokeStyle = '#3a2015'
        q.lineWidth = 13
        q.strokeRect(12, 12, 72, 72)
        q.strokeStyle = MARKS[0][0]
        q.lineWidth = 8
        q.strokeRect(12, 12, 72, 72)
        q.font = `700 50px ${FONT}`
        q.textAlign = 'center'
        q.textBaseline = 'middle'
        q.lineWidth = 9
        q.strokeStyle = '#3a2015'
        q.strokeText(String(i + 1), 48, 51)
        q.fillStyle = MARKS[0][0]
        q.fillText(String(i + 1), 48, 51)
      })
      return flat(new PlaneGeometry(0.95, 0.95), new MeshBasicMaterial({ map, transparent: true, depthTest: false }))
    })
    this.theirs = MARKS.map(([color, corners]) => flat(new RingGeometry(0.37, 0.46, corners), new MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthTest: false })))
    this.open = [0, 1, 2].map(() => flat(new PlaneGeometry(0.86, 0.86), new MeshBasicMaterial({ color: MARKS[0][0], transparent: true, opacity: 0.4, depthWrite: false, side: DoubleSide })))
    this.needs = sprite(1.9, 0.74)
    this.needs.center = new Vector2(0.5, 0)
    scene.add(this.needs)
    for (let i = 0; i < 8; i++) {
      const s = sprite(1.6, 0.6)
      scene.add(s)
      this.signs.push({ s, from: new Vector3(), age: 9 })
    }
  }

  resize(w: number, h: number): void {
    if (!w || !h) return
    this.renderer.setPixelRatio(Math.min(this.slow ? 1.25 : 2, devicePixelRatio || 1))
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  /** The point of the carpet under a point of the screen, in cells. */
  at(clientX: number, clientY: number): Cell | null {
    const b = this.target.getBoundingClientRect()
    const ray = new Raycaster()
    ray.setFromCamera(new Vector2(((clientX - b.left) / b.width) * 2 - 1, 1 - ((clientY - b.top) / b.height) * 2), this.camera)
    const p = ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -0.22), new Vector3())
    return p && [p.x + (WIDE - 1) / 2, -p.z]
  }

  /** Shows what has just happened. */
  tell(e: RideEvent, r: Ride, now: number): void {
    const p = new Vector3(X(e.x), 0.4, Z(e.y))
    // On the other side of the wagon than what it asks for, so that its work is seen.
    const beside = new Vector3(X(e.x) + (e.x > 5 ? 1.25 : -1.25), -0.6, Z(e.y))
    switch (e.k) {
      case 'fell':
        for (let i = 0; i < 7; i++) this.puff(p, e.what === 'tree' ? (i % 2 ? BEECH : '#8fbf5a') : i % 2 ? IRON : '#7c8797', 0.05, new Vector3((Math.random() - 0.5) * 3, 2 + Math.random() * 1.5, (Math.random() - 0.5) * 3), 7)
        return
      case 'drop':
        return this.sign(`+${e.n}`, e.load, beside)
      case 'got':
        return this.sign(`−${e.n}`, 'rail', beside)
      case 'made':
        return this.sign('+1', 'rail', beside.setZ(Z(e.y) + 1.1), '#ffe08a')
      case 'lay':
      case 'raised':
      case 'crash':
        for (let i = 0; i < (e.k === 'lay' ? 4 : 12); i++) this.puff(new Vector3(p.x, 0.1, p.z), '#eadfc8', 0.07, new Vector3((Math.random() - 0.5) * 2, 0.6, (Math.random() - 0.5) * 2))
        return
      case 'bye':
        return this.cat.leaves(e.x, e.y, now)
      case 'purr':
        return this.sign('мур', null, new Vector3(X(e.x), 0.9, Z(e.y)))
      case 'home':
        for (let i = 0; i < 34; i++) this.puff(new Vector3(p.x + (Math.random() - 0.5) * 3, 1.5, p.z + (Math.random() - 0.5) * 3), [RED, SUN, '#6cc08a', '#7fb8d6'][i % 4], 0.06, new Vector3((Math.random() - 0.5) * 3, 3 + Math.random() * 3, (Math.random() - 0.5) * 3), 6)
    }
    void r
  }
  private sign(text: string, what: Icon | null, from: Vector3, paper?: string): void {
    const free = this.signs.reduce((a, b) => (b.age > a.age ? b : a))
    free.age = 0
    free.from.copy(from)
    free.s.material.map = label(text, what, paper)
    free.s.material.needsUpdate = true
  }
  private puff(at: Vector3, color: string, size: number, v: Vector3, heavy = 0): void {
    if (this.calm) return
    const mesh = new Mesh(new SphereGeometry(size, 8, 6), new MeshLambertMaterial({ color }))
    mesh.position.copy(at)
    this.scene.add(mesh)
    this.puffs.push({ mesh, v, life: 1.3, heavy })
  }

  /** All that stands still, counted anew only when something has changed. */
  private build(r: Ride): void {
    const id = `${r.leg}|${r.track.length}|${r.taken.length}|${r.linked}|${Math.floor(r.s / 4)}`
    if (id === this.built) return
    if (!this.built.startsWith(`${r.leg}|`)) this.town(r)
    this.built = id
    const { o, many } = this
    const from = r.track[Math.floor(r.s)][1] - 10
    let [straight, curved] = [0, 0]
    const paint = (m: InstancedMesh, i: number, old: boolean) => m.setColorAt(i, this.tint.set(old ? '#e3bd8a' : '#ffffff'))
    const put = (m: InstancedMesh, i: number, x: number, y: number, turn: number, old: boolean) => {
      o.position.set(X(x), 0, Z(y))
      o.rotation.set(0, turn, 0)
      o.scale.setScalar(1)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
      paint(m, i, old)
    }
    const isOld = (c: Cell) => r.pre.some((p) => p[0] === c[0] && p[1] === c[1])
    r.track.forEach((c, i) => {
      if (c[1] < from || r.taken.includes(i)) return
      const [d, n] = bend(r, i)
      if (d[0] === n[0] && d[1] === n[1]) return put(many.rail, straight++, c[0], c[1], d[0] ? Math.PI / 2 : 0, isOld(c))
      const [cx, cy] = [(n[0] - d[0]) / 2, (n[1] - d[1]) / 2]
      put(many.curve, curved++, c[0] + cx, c[1] + cy, Math.atan2(cy, cx) + Math.PI * 0.75, false)
    })
    if (!r.linked) for (const c of r.pre) put(many.rail, straight++, c[0], c[1], 0, true)
    many.rail.count = straight
    many.curve.count = curved
    for (const m of [many.rail, many.curve]) {
      m.instanceMatrix.needsUpdate = true
      if (m.instanceColor) m.instanceColor.needsUpdate = true
    }
  }
  /** A carpet and a station for every leg. */
  private town(r: Ride): void {
    if (!r.leg) for (const g of [this.rugs, this.houses]) g.clear()
    const last = r.pre[r.pre.length - 1][1]
    const first = r.leg ? r.track[r.track.length - 1][1] : -12
    const rug = carpet(r.towns[r.leg], last - first)
    rug.position.set(0, r.leg * 0.004, Z((last + first) / 2 + 0.5))
    this.rugs.add(rug)
    const [cx, y] = [r.pre[0][0] + r.side, r.pre[0][1] + 1.5]
    solid(this.houses, HOUSE(), X(cx), 0, Z(y))
  }
  /** Another ride: nothing of the one before may be left. */
  restart(): void {
    this.built = ''
    this.eye = 0
    this.fallen = 0
    this.shakes.clear()
    for (const s of this.signs) s.age = 9
    for (const d of this.dolls) this.scene.remove(d.group)
    this.dolls = []
    for (const t of this.tags) this.scene.remove(t.name, t.idle)
    this.tags = []
  }
  /** The sign with the name of the town; its words come from the screen. */
  name(r: Ride, text: string): void {
    const s = sprite(2.3, 0.86)
    s.material.map = label(text, null)
    s.material.depthTest = true
    s.visible = true
    s.position.set(Math.max(-3.2, Math.min(3.2, X(r.pre[0][0] + r.side))), 1.95, Z(r.pre[0][1] + 1.5))
    this.houses.add(s)
  }

  private things(r: Ride): void {
    const { o, many } = this
    const from = r.track[Math.floor(r.s)][1] - 10
    const n = { tree: 0, rock: 0, bog: 0, water: 0, plank: 0, wood: 0, iron: 0 }
    const beat = this.calm ? 0 : Math.sin(this.seconds * 4) * 0.03
    for (const k in r.cells) {
      const what = r.cells[k]
      const comma = k.indexOf(',')
      const [x, y] = [+k.slice(0, comma), +k.slice(comma + 1)]
      if (what === 'house' || y < from || y > from + 34) continue
      const [h, g] = [lot(x, y), lot(y, x)]
      const shake = this.shakes.get(k) ?? 0
      o.scale.setScalar(1)
      o.rotation.set(0, 0, 0)
      o.position.set(X(x), 0, Z(y))
      if (what === 'tree' || what === 'rock') {
        o.position.x += (h - 0.5) * 0.14
        o.position.z += (g - 0.5) * 0.14
        o.rotation.set(0, what === 'tree' ? h * TAU : (h - 0.5) * 0.9, shake > 0 ? Math.sin(shake * 40) * shake * 0.7 : 0)
        o.scale.setScalar((what === 'tree' ? 0.86 : 0.98) + h * 0.22)
      } else if (what === 'bog') o.rotation.y = h * TAU
      else if (what === 'wood' || what === 'iron') {
        o.position.y = 0.16 + beat
        o.rotation.y = h * 2
        o.scale.setScalar(1.35)
      }
      if (what === 'bridge') {
        o.updateMatrix()
        many.plank.setMatrixAt(n.plank++, o.matrix)
      }
      const herd = what === 'bridge' ? 'water' : what
      if (herd === 'water') o.position.y = 0.012
      o.updateMatrix()
      if (n[herd] < many[herd].instanceMatrix.count) many[herd].setMatrixAt(n[herd]++, o.matrix)
    }
    for (const what in n) {
      const herd = many[what as keyof typeof n]
      herd.count = n[what as keyof typeof n]
      herd.instanceMatrix.needsUpdate = true
    }
  }

  /** Whose doll it is, under its feet; dots over one who has nothing to do. */
  private people(r: Ride, now: number, me: number, names: readonly (string | null)[]): void {
    while (this.tags.length < names.length) {
      const [name, idle] = [sprite(1.9, 0.475), sprite(1.7, 0.6375)]
      idle.material.map = label('…', null)
      this.scene.add(name, idle)
      this.tags.push({ name, idle, id: '' })
    }
    this.tags.forEach((t, i) => {
      const u = r.units[i]
      const who = names[i]
      t.name.visible = !!u && !!who && i !== me
      t.idle.visible = !!u && !!who && !u.bot && r.phase === 'ride' && !r.linked && !u.jobs.length && now - u.until > 2
      if (!u || !who) return
      const at = this.dolls[i].group.position
      t.name.position.set(at.x, 0.05, at.z + 0.62)
      t.idle.position.set(at.x, 1.9, at.z)
      const id = `${who}|${!!u.bot}|${markOf(i, me)}`
      if (t.id === id) return
      t.id = id
      t.name.material.map?.dispose()
      t.name.material.map = tag(who, MARKS[markOf(i, me)][0], !!u.bot)
      t.name.material.needsUpdate = true
    })
  }

  draw(r: Ride, now: number, me: number, took: number, title: boolean, names: readonly (string | null)[] = []): void {
    this.seconds += took
    this.build(r)
    const { o, calm } = this
    r.units.forEach((u, i) => {
      const job = u.jobs[0]
      if (u.works && job?.k === 'cut') this.shakes.set(key(job.x, job.y), 0.2 + (i % 2) * 0.02)
    })
    this.things(r)
    for (const [k, left] of this.shakes) left > took ? this.shakes.set(k, left - took) : this.shakes.delete(k)

    // The train of the ride is up to a tick ahead of the picture.
    const goes = r.phase === 'ride' && r.down === null && r.t > r.waits
    const s = goes ? Math.max(0, r.s - Math.max(0, r.t - now) * speedOf(r)) : r.s
    this.fallen = r.down !== null || r.phase === 'lost' ? this.fallen + took : 0
    this.train.show(r, now, s, this.fallen, calm)
    while (this.dolls.length < r.units.length) this.dolls.push(new Doll(this.scene, this.dolls.length))
    this.dolls.forEach((d, i) => {
      d.group.visible = i < r.units.length
      if (d.group.visible) d.show(r, i, now, took, i === me && !title, calm)
    })
    this.people(r, now, me, names)
    while (this.cows.length < r.cows.length) this.cows.push(solid(this.scene, COW()))
    this.cows.forEach((m, i) => {
      const c = r.cows[i]
      m.visible = !!c
      if (!c) return
      const p = Math.max(0, Math.min(1, (now - c.at) * 2.5))
      m.position.set(X(c.from[0] + (c.x - c.from[0]) * p), p < 1 && !calm ? Math.abs(Math.sin(p * TAU)) * 0.16 : 0, Z(c.from[1] + (c.y - c.from[1]) * p))
      if (p < 1) m.rotation.y = Math.atan2(-(c.x - c.from[0]), c.y - c.from[1])
    })
    this.cat.show(r, now, calm)

    // The plans: numbers for one's own, a shape for each of the others.
    const mine = title || r.phase !== 'ride' ? [] : (r.units[me]?.jobs ?? [])
    let ghosts = 0
    let last = r.track[r.track.length - 1]
    this.marks.forEach((m, i) => {
      const job = mine[i]
      m.visible = !!job && job.k !== 'lay'
      if (job?.k === 'lay') {
        o.position.set(X(job.x), 0.01, Z(job.y))
        o.rotation.set(0, job.x !== last[0] ? Math.PI / 2 : 0, 0)
        o.scale.setScalar(1)
        o.updateMatrix()
        this.many.ghost.setMatrixAt(ghosts++, o.matrix)
        last = [job.x, job.y]
      }
      if (!m.visible) return
      const [x, y] = job.k === 'wagon' ? wagon(r) : [job.x, job.y]
      m.position.set(X(x), 0.13, Z(y))
      m.scale.setScalar(calm ? 1 : 1 + Math.sin(this.seconds * 6 + i) * 0.05)
    })
    this.many.ghost.count = ghosts
    this.many.ghost.instanceMatrix.needsUpdate = true
    this.theirs.forEach((m) => (m.visible = false))
    r.units.forEach((u, i) => {
      const job = i !== me && !title && r.phase === 'ride' ? u.jobs[0] : undefined
      const m = this.theirs[markOf(i, me)]
      if (!m) return
      m.visible = !!job
      if (job) m.position.set(X(job.x), 0.12, Z(job.y))
    })
    const ends = title || !r.units[me] ? [] : openEnds(r, me)
    this.open.forEach((m, i) => {
      m.visible = !!ends[i]
      if (!m.visible) return
      m.position.set(X(ends[i][0]), 0.05, Z(ends[i][1]))
      ;(m.material as MeshBasicMaterial).opacity = calm ? 0.45 : 0.36 + Math.sin(this.seconds * 5) * 0.18
    })

    // What the wagon asks for.
    const lack = lacks(r)
    this.needs.visible = !title && r.phase === 'ride' && !r.linked && r.down === null && !!lack && lack !== 'full'
    if (this.needs.visible) {
      const id = String(lack)
      let map = this.needMaps.get(id)
      if (!map) this.needMaps.set(id, (map = need(lack === 'iron', lack === 'wood')))
      if (this.needs.material.map !== map) {
        this.needs.material.map = map
        this.needs.material.needsUpdate = true
      }
      const [x, y] = along(r, s - CAR)
      // Beside the wagon: over it, it would hide the work.
      this.needs.position.set(X(x) + (x > 5 ? -1.5 : 1.5), 0.35 + (calm ? 0 : Math.sin(this.seconds * 3) * 0.04), Z(y))
    }
    for (const sign of this.signs) {
      sign.age += took
      sign.s.visible = sign.age < 1.4
      if (!sign.s.visible) continue
      sign.s.position.set(Math.max(-3.8, Math.min(3.8, sign.from.x)), 1.4 + sign.from.y + (calm ? 0.4 : sign.age * 0.7), sign.from.z)
      sign.s.material.opacity = Math.min(1, (1.4 - sign.age) * 3)
    }
    if (goes && !title && (this.smoke -= took) < 0) {
      this.smoke = r.linked ? 0.12 : 0.45
      const top = this.train.cars[0].localToWorld(new Vector3(0, 1, -0.3))
      this.puff(top, '#fbf3e4', 0.13, new Vector3(0, 0.7, 0.15))
    }
    for (const p of this.puffs) {
      p.life -= took
      p.mesh.position.addScaledVector(p.v, took)
      p.v.y -= p.heavy * took
      p.mesh.scale.setScalar(Math.max(0.01, (p.heavy ? 1 : 1.4 - p.life * 0.5) * Math.min(1, p.life * 2)))
      if (p.life > 0) continue
      this.scene.remove(p.mesh)
      p.mesh.geometry.dispose()
      ;(p.mesh.material as MeshLambertMaterial).dispose()
    }
    this.puffs = this.puffs.filter((p) => p.life > 0)

    this.look(r, s, took, title)
    this.renderer.render(this.scene, this.camera)
    // A phone that cannot keep up gets fewer dots.
    if (this.frames++ > 30 && this.slow < 1 && took > 0.034) this.slow += 0.01
    if (this.slow >= 1 && this.slow < 2) {
      this.slow = 2
      this.resize(this.target.clientWidth, this.target.clientHeight)
    }
  }

  private look(r: Ride, s: number, took: number, title: boolean): void {
    const { camera, sun } = this
    const { aspect } = camera
    const [, front] = along(r, s)
    const half = Math.tan((camera.fov * Math.PI) / 360)
    // The whole width of the carpet, but on a wide screen no fewer than twelve rows.
    const far = Math.max(4.75 / (half * aspect), 6.2 / half)
    const rows = (half * far) / 0.8
    // Under a card the train is seen above it.
    const want = front + rows * (title || r.phase !== 'ride' ? -0.3 : 0.4)
    this.eye = this.eye ? this.eye + (want - this.eye) * Math.min(1, took * 2.2) : want
    camera.position.set(0, far * 0.8, Z(this.eye) + far * 0.6)
    if (this.fallen && this.fallen < 0.5 && !this.calm) camera.position.x += Math.sin(this.fallen * 60) * 0.15 * (1 - this.fallen * 2)
    camera.lookAt(0, 0, Z(this.eye))
    sun.position.set(-6, 14, Z(this.eye) + 5)
    sun.target.position.set(0, 0, Z(this.eye) - 1)
    this.floor.position.set(0, -0.06, Math.round(Z(this.eye) / 16) * 16)
  }

  dispose(): void {
    this.scene.traverse((o) => {
      if (!(o instanceof Mesh || o instanceof Sprite)) return
      if (o instanceof Mesh) o.geometry.dispose()
      for (const m of [o.material].flat() as (MeshLambertMaterial | SpriteMaterial)[]) {
        m.map?.dispose()
        m.dispose()
      }
    })
    for (const map of this.needMaps.values()) map.dispose()
    this.sun.dispose()
    this.renderer.dispose()
  }
}
