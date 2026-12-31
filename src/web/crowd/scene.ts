/** The fair as a pop-up book: flat paper pieces that stand on two open pages. Draws what a player sees and knows nothing of the rules. */
import {
  AdditiveBlending, AmbientLight, BoxGeometry, BufferGeometry, CanvasTexture, CircleGeometry, Color, ColorManagement, CylinderGeometry, DirectionalLight, DoubleSide, ExtrudeGeometry, Float32BufferAttribute,
  Fog, Group, IcosahedronGeometry, InstancedMesh, LinearSRGBColorSpace, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, PerspectiveCamera, Plane, PlaneGeometry, Raycaster, RingGeometry, Scene, Shape,
  SphereGeometry, Sprite, SpriteMaterial, Vector2, Vector3, WebGLRenderer, type Material,
} from 'three'
import { COATS, GUESTS, HATS, type Guest } from '../../crowd/fair'
import { apart, dances, GATE, LONG, placeAt, placeOf, PLACES, whereIs, WIDE, type Place, type PlaceId, type Point } from '../../crowd/field'

// The colours are those of dyed paper: they are meant as written, without a conversion for light.
ColorManagement.enabled = false
export const C = { ink: '#351a52', mag: '#cf2b78', mint: '#4fbf9f', org: '#ff8b3d', white: '#fffafd', sun: '#ffd34f', blue: '#4a6fd8', leaf: '#1f8a70', shade: '#c5b3e6' }
const COAT = ['#8c5bb8', '#e07aa6', '#5a7fcf', '#e59a5b', '#63ab93']
const HAT = ['#fffafd', '#351a52', '#ffd34f']
/** The players at the end: the first is the one who looks. */
export const TRACES = [C.mag, C.blue, '#d9661a', C.leaf, '#8a3fc4', '#a3162a', '#0f7f9c', '#7a5a12', C.ink, '#5d7a16']
/** Names over the fair at the end: of the players, and of guests that walked as they do. */
const TAGS = 13
const TAU = Math.PI * 2
/** A page is wider than the field by a margin for the trees. */
const PAGE = 47
const PAGE_LONG = 112
const BITS = 60
const DROPS = 150
const PLACE_COLOR: Record<PlaceId, string> = { fruit: C.mag, pots: C.org, mirror: C.mint, well: C.blue, honey: C.sun, music: C.mint, ride: C.mag, fate: C.blue }

type Pen = CanvasRenderingContext2D
type Corner = readonly number[] // x, y, or the handle and the end of a curve

/** The same every time, so that nothing jumps when the scene is made anew. */
export function lots(seed: number): () => number {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647
}
const ease = (v: number) => 1 - (1 - Math.max(0, Math.min(1, v))) ** 3
const paint = (color: string, more: object = {}) => new MeshLambertMaterial({ color, side: DoubleSide, ...more })
/** A coloured face and a white cut edge. */
const paper = (color: string) => [paint(color), paint(C.white)]

function add(up: Object3D, geometry: BufferGeometry, look: string | Material | Material[], x = 0, y = 0, z = 0): Mesh {
  const mesh = new Mesh(geometry, typeof look === 'string' ? paint(look) : look)
  mesh.position.set(x, y, z)
  mesh.castShadow = mesh.receiveShadow = true
  up.add(mesh)
  return mesh
}
function picture(w: number, h: number, draw: (q: Pen) => void): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d')!)
  const texture = new CanvasTexture(canvas)
  texture.anisotropy = 4
  return texture
}
function cut(corners: readonly Corner[], deep = 0.16): ExtrudeGeometry {
  const shape = new Shape()
  corners.forEach((c, i) => {
    if (!i) shape.moveTo(c[0], c[1])
    else if (c.length > 2) shape.quadraticCurveTo(c[0], c[1], c[2], c[3])
    else shape.lineTo(c[0], c[1])
  })
  return new ExtrudeGeometry(shape, { depth: deep, bevelEnabled: false, curveSegments: 5 })
}
/** Triangles from their corners. */
function sheet(points: number[]): BufferGeometry {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3))
  geometry.computeVertexNormals()
  return geometry
}
const oval = (x: number, y: number, a: number, b = a, turn = 0) => {
  const path = new Path2D()
  path.ellipse(x, y, a, b, turn, 0, TAU)
  return path
}
/** A piece of paper glued to another, with its shadow. */
function glue(q: Pen, path: Path2D, color: string, high = 4): void {
  q.save()
  q.translate(high * 0.6, high * 0.7)
  q.fillStyle = 'rgba(53,26,82,.2)'
  q.fill(path)
  q.restore()
  q.fillStyle = color
  q.fill(path)
  q.lineWidth = 1.2
  q.strokeStyle = 'rgba(255,255,255,.7)'
  q.stroke(path)
}

/** Both pages, ten dots to a step. */
const land = () =>
  picture(PAGE * 20, PAGE_LONG * 10, (q) => {
    const lot = lots(3)
    q.fillStyle = '#cdbbea'
    q.fillRect(0, 0, 940, 1120)
    q.translate(470, 560)
    glue(q, new Path2D('M-370 -440Q-190 -500 -10 -460Q210 -500 370 -420Q410 -180 360 0Q420 220 360 450Q110 520 -10 480Q-230 530 -360 450Q-420 220 -370 20Q-410 -220 -370 -440Z'), '#dccbf3', 8)
    const well = placeOf('well')
    for (const [x, y] of [GATE, ...PLACES.map((p) => [p.x, p.y] as const)]) {
      q.strokeStyle = '#f1e6fb'
      q.lineWidth = 46
      q.lineCap = 'round'
      q.beginPath()
      q.moveTo(x * 10, y * 10)
      q.quadraticCurveTo(x * 5 + 20, (y + well.y) * 5 - 16, 0, well.y * 10)
      q.stroke()
    }
    glue(q, oval(0, well.y * 10, 108, 104), '#f1e6fb', 3)
    for (let i = 0; i < 90; i++) {
      const [x, y] = [(lot() - 0.5) * 72, (lot() - 0.5) * 88]
      if (PLACES.every((p) => apart([x, y], [p.x, p.y]) > p.r)) glue(q, oval(x * 10, y * 10, 4, 2.4, lot() * 3), [C.mag, C.sun, C.org, C.mint][i % 4], 1)
    }
    q.setTransform(1, 0, 0, 1, 0, 0)
    q.globalAlpha = 0.07
    for (let i = 0; i < 14_000; i++) {
      q.fillStyle = lot() > 0.5 ? '#fff' : C.ink
      q.fillRect(lot() * 940, lot() * 1120, 1.5, 1.5)
    }
    q.globalAlpha = 1
    const fold = q.createLinearGradient(420, 0, 520, 0)
    for (const [at, color] of [[0, 'rgba(53,26,82,0)'], [0.49, 'rgba(53,26,82,.16)'], [0.5, 'rgba(53,26,82,.5)'], [0.51, 'rgba(255,255,255,.25)'], [1, 'rgba(255,255,255,0)']] as const) fold.addColorStop(at, color)
    q.fillStyle = fold
    q.fillRect(420, 0, 100, 1120)
  })

const SIGNS: Partial<Record<PlaceId, (q: Pen) => void>> = {
  fruit: (q) => (glue(q, oval(0, 2, 13, 12), '#e2342f', 2), glue(q, oval(5, -12, 7, 3.5, -0.5), C.mint, 1)),
  pots: (q) => glue(q, new Path2D('M-6 -16h12l-2 6q12 8 4 22h-16q-8 -14 4 -22Z'), '#b8542a', 2),
  honey: (q) => {
    glue(q, new Path2D('M0 14l-15 -15q-3 -11 7 -13q5 0 8 6q3 -6 8 -6q10 2 7 13Z'), '#b36a2c', 2)
    q.strokeStyle = '#fff'
    q.lineWidth = 1.6
    q.setLineDash([2, 2])
    q.stroke(new Path2D('M0 9l-10 -10q-1 -7 4 -7M0 9l10 -10q1 -7 -4 -7'))
  },
  fate: (q) => glue(q, new Path2D('M8 10a14 14 0 1 1 0 -23a11 11 0 0 0 0 23Z'), C.sun, 2),
}
function sign(up: Object3D, id: PlaceId, r: number, y: number, z: number): void {
  const map = picture(128, 128, (q) => {
    q.fillStyle = C.white
    q.fillRect(0, 0, 128, 128)
    q.translate(64, 64)
    q.scale(2.7, 2.7)
    SIGNS[id]!(q)
  })
  add(up, new CircleGeometry(r, 24), paint('#fff', { map }), 0, y, z)
}

/** A moving part of a place: gets the time in seconds. */
type Moves = (t: number) => void

function stall(g: Group, id: PlaceId, color: string): void {
  const goods = { fruit: ['#e2342f', C.mint, '#e2342f'], pots: ['#b8542a', '#e07a3f', '#8c3f20'], honey: ['#b36a2c', '#d99a4a', C.mag] }[id as 'fruit']
  add(g, new BoxGeometry(8.4, 2.3, 3.2), C.white, 0, 1.15, 0.4)
  add(g, new BoxGeometry(8.8, 0.3, 3.7), color, 0, 2.4, 0.4)
  add(g, new BoxGeometry(8.4, 5.2, 0.2), '#f1e8fb', 0, 2.6, -2.6)
  for (const x of [-4.1, 4.1]) add(g, new BoxGeometry(0.25, 5.3, 0.25), C.ink, x, 2.65, 2.2)
  for (let i = 0; i < 8; i++) {
    const stripe = i % 2 ? C.white : color
    const x = -4.025 + i * 1.15
    add(g, new BoxGeometry(1.15, 0.14, 6), stripe, x, 5.9, -0.1).rotation.x = 0.26
    add(g, cut([[-0.575, 0], [-0.575, -0.8], [0, -1.5, 0.575, -0.8], [0.575, 0]], 0.1), stripe, x, 5.15, 2.78)
  }
  for (let i = 0; i < 9; i++) add(g, id === 'pots' ? new CylinderGeometry(0.42, 0.3, 0.9, 8) : new IcosahedronGeometry(0.45, 0), goods[i % 3], -3.6 + (i % 5) * 1.8 + (i > 4 ? 0.9 : 0), 2.95, i > 4 ? -0.3 : 1)
  add(g, new BoxGeometry(0.2, 2, 0.1), C.ink, 0, 6.2, -0.1)
  sign(g, id, 1.4, 7.6, 0)
}

function well(g: Group): Moves {
  for (const [r, h, y, color] of [[4.8, 0.9, 0.45, C.shade], [4.1, 1, 0.5, '#6fa9ea'], [1.7, 2.3, 1.15, C.shade], [2.3, 0.3, 2.5, '#e9dff8']] as const) add(g, new CylinderGeometry(r, r, h, 28), color, 0, y)
  const water = Array.from({ length: 9 }, (_, i) => {
    const jet = add(g, cut([[0, 0], [1.4, 3.4, 3, -1.8], [3.3, -1.7], [1.5, 4.2, 0, 0.5]], 0.1), '#9cc8f8', 0, 2.6)
    jet.rotation.y = (i * TAU) / 9
    return jet
  })
  return (t) => water.forEach((jet, i) => (jet.scale.y = 1 + Math.sin(t * 6 + i * 2) * 0.1))
}

function ride(g: Group, color: string): Moves {
  add(g, new CylinderGeometry(5.2, 5.4, 0.5, 28), C.shade, 0, 0.25)
  const top = new Group()
  g.add(top)
  add(top, new CylinderGeometry(0.35, 0.35, 6), C.sun, 0, 3)
  for (let i = 0; i < 12; i++) {
    const [a, b] = [(i * TAU) / 12, ((i + 1) * TAU) / 12]
    add(top, sheet([0, 8, 0, Math.cos(a) * 5.4, 5.6, Math.sin(a) * 5.4, Math.cos(b) * 5.4, 5.6, Math.sin(b) * 5.4]), i % 2 ? C.white : color)
    add(top, cut([[-1.35, 0], [1.35, 0], [0, -1.1]], 0.08), [C.sun, C.org, C.mint][i % 3], Math.cos(a) * 5.25, 5.6, Math.sin(a) * 5.25).rotation.y = Math.PI / 2 - a
  }
  const horse: Corner[] = [[-1.4, 0], [-1.3, 1.5], [-1.7, 1.6], [-1.2, 1.9], [0.6, 1.8], [1, 3], [1.5, 3.1], [2, 2.3], [1.4, 2.2], [1.2, 1.3], [1.1, 0], [0.7, 0], [0.6, 0.9], [-0.8, 0.9], [-1, 0]]
  for (let i = 0; i < 6; i++) {
    const a = (i * TAU) / 6
    add(top, cut(horse), paper([C.white, C.sun, C.org][i % 3]), Math.cos(a) * 3.9, 1, Math.sin(a) * 3.9).rotation.y = -a - Math.PI / 2
    add(top, new CylinderGeometry(0.1, 0.1, 5.2), C.sun, Math.cos(a) * 3.9, 3, Math.sin(a) * 3.9)
  }
  add(top, new SphereGeometry(0.6, 10, 8), C.sun, 0, 8.2)
  return (t) => (top.rotation.y = t * 0.45)
}

function music(g: Group, color: string): Moves {
  add(g, new CylinderGeometry(4.4, 4.7, 0.8, 8), '#fff0d8', 0, 0.4)
  add(g, cut([[-4, 0], [-4.6, 5, -2, 6], [0, 8.6, 2, 6], [4.6, 5, 4, 0], [3.2, 0], [3.4, 4, 1.5, 5], [0, 6.6, -1.5, 5], [-3.4, 4, -3.2, 0]], 0.3), paper(color), 0, 0.8, -2.4)
  const man = new Group()
  man.position.set(0, 0.8, 0.2)
  g.add(man)
  add(man, cut([[-1.1, 0], [-0.8, 2.6], [0, 3.2, 0.8, 2.6], [1.1, 0]]), paper(C.ink))
  add(man, new CircleGeometry(0.75, 16), '#e9b98f', 0, 3.6, 0.2)
  add(man, cut([[-1.1, 0], [1.1, 0], [1.1, 0.25], [0.6, 0.25], [0.5, 1.3], [-0.5, 1.3], [-0.6, 0.25], [-1.1, 0.25]]), paper(C.mag), 0, 4, 0.1)
  add(man, cut([[-0.5, -0.4], [-0.7, 0, -0.4, 0.4], [0, 0.2, 0.3, 0.5], [0.8, 0, 0.3, -0.5], [0, -0.2, -0.5, -0.4]]), paper(C.org), 1, 2.7, 0.3)
  const bow = add(man, new BoxGeometry(2.2, 0.12, 0.1), C.white, 1, 2.9, 0.55)
  return (t) => {
    bow.position.x = 1 + Math.sin(t * 9) * 0.5
    man.rotation.z = Math.sin(t * 2.5) * 0.06
  }
}

function tent(g: Group, color: string): void {
  const at = (r: number, y: number, a: number) => [Math.cos(a) * r, y, Math.sin(a) * r]
  for (let i = 0; i < 10; i++) {
    const [a, b] = [(i * TAU) / 10, ((i + 1) * TAU) / 10]
    const [low, high] = [at(4.3, 0, a), at(4, 3.6, b)]
    add(g, sheet([...low, ...at(4.3, 0, b), ...high, ...low, ...high, ...at(4, 3.6, a), 0, 7.3, 0, ...at(4.9, 3.4, a), ...at(4.9, 3.4, b)]), i % 2 ? C.white : color)
  }
  add(g, cut([[0, 0], [2, 0.5], [0, 1.1]], 0.08), C.mag, 0, 7.1)
  sign(g, 'fate', 1.7, 2.3, 4.5)
}

function mirror(g: Group, color: string): void {
  const map = picture(128, 192, (q) => {
    const shine = q.createLinearGradient(0, 0, 128, 192)
    for (const [at, c] of [[0, '#eaf6ff'], [0.3, '#a9c4ef'], [0.45, '#ffffff'], [0.62, '#b7a5e6'], [1, '#e6fbf4']] as const) shine.addColorStop(at, c)
    q.fillStyle = shine
    q.fillRect(0, 0, 128, 192)
    // Whoever looks into it is seen all crooked.
    q.fillStyle = 'rgba(53,26,82,.45)'
    q.fill(new Path2D('M64 40q22 4 12 26q-4 10 10 26q26 34 -4 84h-44q14 -40 -2 -66q-12 -22 8 -40q-14 -26 20 -30Z'))
  })
  add(g, cut([[-3.1, 0], [-3.1, 5.4], [-3, 8.6, 0, 8.8], [3, 8.6, 3.1, 5.4], [3.1, 0]], 0.4), paper(color), 0, 0, -0.6)
  add(g, new PlaneGeometry(4.6, 6.4), paint('#fff', { map }), 0, 3.9, -0.1)
  for (const x of [-3.2, 3.2]) add(g, cut([[-0.9, 0], [0, 2.4], [0.9, 0]], 0.3), paper(C.sun), x, 0, 0)
  add(g, new SphereGeometry(0.7, 10, 8), C.sun, 0, 9, -0.4)
}

function gate(g: Group): void {
  for (const x of [-6, 6]) {
    add(g, new BoxGeometry(1.7, 8, 1), C.mag, x, 4)
    add(g, new BoxGeometry(2.2, 0.5, 1.5), C.sun, x, 8.2)
  }
  const map = picture(512, 96, (q) => {
    q.fillStyle = C.sun
    q.fillRect(0, 0, 512, 96)
    q.fillStyle = C.ink
    q.font = "700 60px Unbounded, 'Arial Black', sans-serif"
    q.textAlign = 'center'
    q.textBaseline = 'middle'
    q.fillText('ЯРМАРОК', 256, 52)
  })
  add(g, new BoxGeometry(13.8, 2.5, 0.4), [0, 1, 2, 3, 4, 5].map((side) => (side === 4 ? paint('#fff', { map }) : paint(C.sun))), 0, 9.5)
  for (let i = 0; i < 8; i++) add(g, cut([[-0.65, 0], [0.65, 0], [0, -1.2]], 0.08), [C.mag, C.mint, C.org][i % 3], -4.5 + i * 1.3, 8.2, 0.1)
}

/** The three hats differ by shape, not only by colour. */
const HAT_SHAPE = ['M32 50Q72 36 112 50Q72 62 32 50ZM50 47Q52 18 72 18Q92 18 94 47Z', 'M40 48H104V41H92L90 10H54L52 41H40Z', 'M49 54Q46 24 72 22Q98 24 95 54ZM64 24a8 8 0 1 1 16 0Z']
function person(coat: string, hat: number, back: boolean): MeshLambertMaterial {
  const map = picture(144, 206, (q) => {
    const body = new Path2D('M46 88Q72 72 98 88L112 122Q118 138 106 142L102 130L108 200Q72 210 36 200L42 130L38 142Q26 138 32 122Z')
    const head = oval(72, 62, 21)
    const top = new Path2D(HAT_SHAPE[hat])
    q.lineJoin = 'round'
    q.strokeStyle = C.white
    q.lineWidth = 9
    for (const path of [body, head, top]) q.stroke(path)
    q.fillStyle = coat
    q.fill(body)
    q.save()
    q.clip(body)
    q.fillStyle = 'rgba(53,26,82,.16)'
    q.fillRect(74, 70, 60, 140)
    q.restore()
    q.fillStyle = back ? '#6b3f2a' : '#f0c39c'
    q.fill(head)
    if (back) {
      q.fillStyle = C.white
      q.fillRect(50, 120, 44, 5)
    } else {
      q.fillStyle = C.ink
      for (const x of [65, 80]) q.fill(oval(x, 62, 2.6))
      q.fillStyle = 'rgba(207,43,120,.35)'
      for (const x of [59, 86]) q.fill(oval(x, 70, 4))
      q.fillStyle = C.white
      for (const y of [104, 122, 140]) q.fill(oval(72, y, 2.6))
    }
    q.fillStyle = HAT[hat]
    q.fill(top)
    q.lineWidth = 2
    q.strokeStyle = 'rgba(53,26,82,.25)'
    q.stroke(top)
  })
  return paint('#fff', { map, alphaTest: 0.5 })
}

interface Figure {
  g: Group
  body: Mesh
  legs: Mesh[]
  light: Sprite
  step: number
  shown: number // 1 when here, down to 0 after leaving
}

/** What there is to draw now. */
export interface Picture {
  guests: readonly Guest[]
  t: number
  /** The guest of the player; without it, the whole fair is seen from afar. */
  me: number | null
  arrow: boolean
  pick: number | null
  /** How far the finger has pulled the view away from the player. */
  pan: Point
  /** 0 to 1: the errand that is being done. */
  work: number
  bell: { place: PlaceId; age: number } | null
  wet: boolean
  tap: { at: Point; age: number } | null
  /** The lines of the players at the end. */
  dance: boolean
  traces: { line: Point[]; color: string; name: string }[] | null
}

export class FairScene {
  private readonly renderer: WebGLRenderer
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(34, 1, 1, 700)
  private readonly soft: AmbientLight
  private readonly sun: DirectionalLight
  private readonly right: Group
  private readonly pops: Group[] = []
  private readonly moves: Moves[] = []
  private readonly roofs = new Map<Place, { parts: Material[]; seen: number }>()
  private readonly looks: MeshLambertMaterial[]
  private readonly figures: Figure[]
  private readonly rings: Record<'pick' | 'me' | 'other' | 'tap' | 'work', Mesh>
  private readonly arrow: Mesh
  private readonly bell = new Group()
  private readonly rain: InstancedMesh
  private readonly bits: InstancedMesh
  private readonly fall = Array.from({ length: DROPS }, (_, i) => ({ x: ((i * 73) % DROPS) / DROPS, z: ((i * 37) % DROPS) / DROPS, y: ((i * 91) % DROPS) / DROPS }))
  private flying: { p: Vector3; v: Vector3; turn: number; life: number; color: Color }[] = []
  private readonly ink: Pen
  private readonly lines: Mesh
  private readonly linesMap: CanvasTexture
  private readonly tags: Sprite[]
  private tagged = ''
  private readonly eye = new Vector3(0, 100, 130)
  private readonly look = new Vector3()
  private readonly o = new Object3D()
  private open = 0
  private seconds = 0
  private night = false
  private reach = 130
  private pace = 16
  private frames = 0
  private fine = true

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true })
    this.renderer.outputColorSpace = LinearSRGBColorSpace
    this.renderer.shadowMap.enabled = true
    const { scene } = this
    scene.background = new Color()
    scene.fog = new Fog(0, 95, 230)
    this.soft = new AmbientLight()
    this.sun = new DirectionalLight()
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(1536, 1536)
    this.sun.shadow.bias = -0.0012
    this.sun.shadow.normalBias = 0.03
    scene.add(this.soft, this.sun, this.sun.target)

    const map = land()
    const [left, right] = [-1, 1].map((side) => {
      const page = new Group()
      const geometry = new PlaneGeometry(PAGE, PAGE_LONG).rotateX(-Math.PI / 2)
      const { uv } = geometry.attributes
      for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) / 2 + (side > 0 ? 0.5 : 0))
      geometry.translate((side * PAGE) / 2, 0, 0)
      add(page, geometry, paint('#fff', { map })).castShadow = false
      add(page, new BoxGeometry(PAGE, 1.3, PAGE_LONG), C.white, (side * PAGE) / 2, -0.7)
      add(page, new BoxGeometry(PAGE + 1.6, 0.5, PAGE_LONG + 3.5), C.mag, (side * (PAGE + 1.6)) / 2, -1.6)
      scene.add(page)
      return page
    })
    this.right = right
    add(scene, new PlaneGeometry(600, 600).rotateX(-Math.PI / 2), '#7d66ae', 0, -1.95).castShadow = false

    /** Something that stands up when the book is opened. */
    const pop = (x: number, y: number) => {
      const g = new Group()
      g.position.set(x, 0, y)
      ;(Math.abs(x) < 2 ? scene : x < 0 ? left : right).add(g)
      this.pops.push(g)
      return g
    }
    for (const place of PLACES) {
      const g = pop(place.x, place.y)
      const moves = this.build(g, place.id, PLACE_COLOR[place.id])
      if (moves) this.moves.push(moves)
      const parts: Material[] = []
      g.traverse((o) => o instanceof Mesh && parts.push(...[o.material as Material | Material[]].flat()))
      this.roofs.set(place, { parts, seen: 1 })
    }
    gate(pop(GATE[0], GATE[1] - 0.8))
    this.trees(pop)

    this.looks = Array.from({ length: COATS * HATS * 2 }, (_, i) => person(COAT[Math.floor(i / 2) % COATS], Math.floor(i / 2 / COATS), i % 2 === 1))
    const body = new PlaneGeometry(3, 4.3).translate(0, 2.15, 0)
    const leg = cut([[-0.32, 0], [0.32, 0], [0.28, -1.25], [0.62, -1.25], [0.62, -1.6], [-0.28, -1.6]], 0.1)
    const dark = paint(C.ink)
    const glow = new SpriteMaterial({
      map: picture(64, 64, (q) => {
        const g = q.createRadialGradient(32, 32, 2, 32, 32, 31)
        for (const [at, color] of [[0, 'rgba(255,214,120,1)'], [0.3, 'rgba(255,170,70,.45)'], [1, 'rgba(255,150,60,0)']] as const) g.addColorStop(at, color)
        q.fillStyle = g
        q.fillRect(0, 0, 64, 64)
      }),
      blending: AdditiveBlending,
      depthWrite: false,
    })
    this.figures = Array.from({ length: GUESTS }, (_, i) => {
      const g = new Group()
      const light = new Sprite(glow)
      light.scale.set(5, 5, 1)
      light.position.set(1.4, 2.6, 0.4)
      g.add(light)
      scene.add(g)
      return { g, body: add(g, body, this.looks[0], 0, 1.15, 0.08), legs: [-0.5, 0.5].map((x) => add(g, leg, dark, x, 1.6)), light, step: i, shown: 1 }
    })

    const ring = (color: string, r: number) => {
      const mesh = add(scene, new RingGeometry(r, r + 0.45, 32).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color, transparent: true, depthWrite: false }), 0, 0.12)
      mesh.castShadow = mesh.receiveShadow = false
      return mesh
    }
    this.rings = { pick: ring(C.mag, 1.9), me: ring(C.mag, 2.3), other: ring(C.ink, 2.3), tap: ring(C.mag, 0.9), work: ring(C.leaf, 2.3) }
    this.arrow = add(scene, cut([[-1.1, 1.5], [1.1, 1.5], [0, 0]], 0.3), paper(C.mag))
    scene.add(this.bell)
    add(this.bell, cut([[-1.9, 0], [-1.2, 0.6, -1.2, 1.7], [-1.1, 3.2, 0, 3.2], [1.1, 3.2, 1.2, 1.7], [1.2, 0.6, 1.9, 0]], 0.4), paper(C.sun))
    add(this.bell, new SphereGeometry(0.5, 8, 6), C.org, 0, -0.2, 0.2)

    this.rain = new InstancedMesh(cut([[0, 1.3], [0.8, 0, 0, -0.5], [-0.8, 0, 0, 1.3]], 0.06), paint('#8fb8f5'), DROPS)
    this.bits = new InstancedMesh(new PlaneGeometry(0.8, 0.55), paint('#fff'), BITS)
    this.rain.frustumCulled = this.bits.frustumCulled = false
    scene.add(this.rain, this.bits)

    this.linesMap = picture(PAGE * 20, PAGE_LONG * 10, () => {})
    this.ink = (this.linesMap.image as HTMLCanvasElement).getContext('2d')!
    this.lines = add(scene, new PlaneGeometry(PAGE * 2, PAGE_LONG).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: this.linesMap, transparent: true, depthWrite: false }), 0, 0.09)
    this.lines.castShadow = false
    this.tags = Array.from({ length: TAGS }, () => {
      const tag = new Sprite(new SpriteMaterial({ depthTest: false }))
      tag.scale.set(15, 3.9, 1)
      scene.add(tag)
      return tag
    })
    this.evening(false)
  }

  private build(g: Group, id: PlaceId, color: string): Moves | void {
    switch (id) {
      case 'well':
        return well(g)
      case 'ride':
        return ride(g, color)
      case 'music':
        return music(g, color)
      case 'fate':
        return tent(g, color)
      case 'mirror':
        return mirror(g, color)
      default:
        return stall(g, id, color)
    }
  }

  private trees(pop: (x: number, y: number) => Group): void {
    const lot = lots(7)
    for (let i = 0; i < 54; i++) {
      const edge = i % 4
      const x = edge === 0 ? -44 + lot() * 4 : edge === 1 ? 40 + lot() * 4 : (lot() - 0.5) * WIDE
      const y = edge === 2 ? -54 + lot() * 4 : edge === 3 ? LONG / 2 + 1 + lot() * 4 : (lot() - 0.5) * LONG
      if (Math.abs(x) < 12 && y < -41) continue // the gate
      const h = 5 + lot() * 4.5
      const crown = cut([[-0.3, 0], [-0.3, h * 0.4], [-h * 0.42, h * 0.4], [-h * 0.62, h * 0.66, -h * 0.36, h * 0.76], [-h * 0.34, h * 1.08, 0, h], [h * 0.34, h * 1.08, h * 0.36, h * 0.76], [h * 0.62, h * 0.66, h * 0.42, h * 0.4], [0.3, h * 0.4], [0.3, 0]], 0.14)
      const g = pop(x, y)
      const color = paper(['#2d8f78', '#4fbf9f', '#3ba58a', '#7fdabf'][Math.floor(lot() * 4)])
      for (const turn of [0, Math.PI / 2]) add(g, crown, color).rotation.y = turn + 0.5 + lot() * 0.3
    }
  }

  evening(night: boolean): void {
    this.night = night
    const sky = night ? '#2a1a4a' : '#8d77bd'
    ;(this.scene.background as Color).set(sky)
    this.scene.fog!.color.set(sky)
    // The lamps are given as the light that paper sends back.
    this.soft.color.set(night ? '#8f86dd' : '#e2d6ff')
    this.soft.intensity = (night ? 0.5 : 0.7) * Math.PI
    this.sun.color.set(night ? '#9aa6ff' : '#ffe9c4')
    this.sun.intensity = (night ? 0.22 : 0.54) * Math.PI
  }

  resize(w: number, h: number): void {
    if (!w || !h) return
    this.renderer.setPixelRatio(Math.min(this.fine ? 2 : 1.25, devicePixelRatio || 1))
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  /** The point of the ground under the finger. */
  ground(x: number, y: number): Point | null {
    const { clientWidth: w, clientHeight: h } = this.canvas
    const ray = new Raycaster()
    ray.setFromCamera(new Vector2((x / w) * 2 - 1, 1 - (y / h) * 2), this.camera)
    const hit = ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), 0), new Vector3())
    return hit && [hit.x, hit.z]
  }
  /** Where on the canvas a point of the fair is. */
  onScreen([x, z]: Point, high = 0): Point {
    const v = new Vector3(x, high, z).project(this.camera)
    return [((v.x + 1) / 2) * this.canvas.clientWidth, ((1 - v.y) / 2) * this.canvas.clientHeight]
  }
  /** The person nearest to the finger. */
  guestAt(x: number, y: number, { guests, t, me }: Pick<Picture, 'guests' | 't' | 'me'>): number | null {
    let best: number | null = null
    let near = 40
    guests.forEach((g, i) => {
      if (i === me || g.gone !== undefined) return
      const far = apart(this.onScreen(whereIs(g.leg, t).p, 2.8), [x, y])
      if (far < near) [best, near] = [i, far]
    })
    return best
  }

  /** Torn paper where somebody has been pointed at. */
  burst([x, z]: Point): void {
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * TAU
      const v = Math.random() * 6
      this.flying.push({ p: new Vector3(x, 3.5, z), v: new Vector3(Math.cos(a) * v, 9 + Math.random() * 8, Math.sin(a) * v), turn: Math.random() * 6, life: 2, color: new Color([C.mag, C.sun, C.mint, C.white][i % 4]) })
    }
    this.flying = this.flying.slice(-BITS)
  }

  draw(p: Picture, took: number, calm: boolean): void {
    this.watchPace(took * 1000)
    const dt = Math.min(0.05, took)
    this.seconds += dt
    const time = calm ? 0 : this.seconds
    // The book is opened: first the page, then all that stands on it.
    this.open = calm ? 1 : Math.min(1, this.open + dt / 2.6)
    this.right.rotation.z = Math.PI * (1 - ease(this.open / 0.55)) * 0.97
    this.pops.forEach((g, i) => (g.scale.y = Math.max(0.01, ease((this.open - 0.42 - (i % 9) * 0.02) / 0.35))))
    this.moves.forEach((move) => move(time))
    this.aim(p, dt, calm)
    this.people(p, dt, calm)
    this.marks(p, time)
    this.weather(p.wet, dt)
    this.trace(p.traces)
    this.renderer.render(this.scene, this.camera)
  }

  private aim({ guests, me, t, pan }: Picture, dt: number, calm: boolean): void {
    const wide = this.camera.aspect
    const far = me === null
    this.reach = far ? Math.max(130, 112 / wide) : Math.max(70, 50 / wide)
    const { reach, eye, look, sun } = this
    const goal = new Vector3(0, 0, reach * 0.14)
    if (!far) {
      const [x, y] = whereIs(guests[me].leg, t).p
      const within = (v: number, half: number, most: number) => Math.max(half * 0.6 - most, Math.min(most - half * 0.6, v))
      goal.set(within(x + pan[0], wide * reach * 0.3, PAGE - 3), 0, within(y + pan[1], reach * 0.3, PAGE_LONG / 2 - 2))
    }
    const near = calm ? 1 : 1 - Math.exp(-dt * 4.5)
    look.lerp(goal, near)
    const yaw = far && !calm ? Math.sin(this.seconds * 0.1) * 0.3 : 0
    const [low, high] = [Math.cos(0.8) * reach, Math.sin(0.8) * reach]
    eye.lerp(goal.set(look.x + Math.sin(yaw) * low, high, look.z + Math.cos(yaw) * low), near)
    this.camera.position.copy(eye)
    this.camera.lookAt(look)
    const fog = this.scene.fog as Fog
    fog.near = reach * 1.3
    fog.far = reach * 2.8
    sun.position.set(look.x - 26, 52, look.z + 22)
    sun.target.position.copy(look)
    const { camera } = sun.shadow
    const side = far ? 62 : 36
    if (camera.right !== side) {
      Object.assign(camera, { left: -side, right: side, top: side, bottom: -side, near: 1, far: 160 })
      camera.updateProjectionMatrix()
    }
    // A roof between the eye and the player turns to thin paper.
    const own = far ? null : whereIs(guests[me].leg, t).p
    for (const [place, roof] of this.roofs) {
      const hides = own && own[1] < place.y + 0.5 && own[1] > place.y - 12.5 && Math.abs(own[0] - place.x) < 6.2
      const seen = roof.seen + ((hides ? 0.35 : 1) - roof.seen) * 0.15
      if (Math.abs(seen - roof.seen) < 0.001) continue
      roof.seen = seen
      for (const m of roof.parts) {
        const thin = seen < 0.98
        if (m.transparent !== thin) m.needsUpdate = true
        m.transparent = thin
        m.opacity = thin ? seen : 1
      }
    }
  }

  private people({ guests, t, dance }: Picture, dt: number, calm: boolean): void {
    const here = this.open > 0.75
    this.figures.forEach((f, i) => {
      const guest = guests[i]
      f.shown = guest.gone !== undefined && t >= guest.gone ? Math.max(0, f.shown - (calm ? 1 : dt * 3)) : 1
      f.g.visible = here && f.shown > 0
      if (!f.g.visible) return
      const { p, dir, walks } = whereIs(guest.leg, t)
      // At a place one looks at the place.
      const at = walks ? null : placeAt(p)
      const way = at ? Math.atan2(at.y - p[1], at.x - p[0]) : dir
      if (walks) f.step += dt * guest.leg.speed * 1.84
      const swing = walks && !calm ? Math.sin(f.step) : 0
      f.body.material = this.looks[(guest.coat + guest.hat * COATS) * 2 + (Math.sin(way) < -0.25 ? 1 : 0)]
      const hop = dance && !walks && !calm && dances(p) ? Math.abs(Math.sin(this.seconds * 5.2 + i)) * 0.9 : 0
      f.g.position.set(p[0], Math.abs(swing) * 0.25 + hop, p[1])
      f.g.rotation.set(-0.16, Math.atan2(this.eye.x - p[0], this.eye.z - p[1]) * 0.8, swing * 0.07)
      const size = ease((this.open - 0.75) * 4) * f.shown
      f.g.scale.set(Math.max(0.01, size) * (Math.cos(way) < 0 ? -1 : 1), Math.max(0.01, size), Math.max(0.01, size))
      f.legs[0].rotation.z = swing * 0.6
      f.legs[1].rotation.z = -swing * 0.6
      f.light.visible = this.night
    })
  }

  private marks({ guests, t, me, arrow, pick, work, bell, tap }: Picture, time: number): void {
    const { rings } = this
    const lay = (mesh: Object3D, at: Point | null | undefined, size = 1) => {
      mesh.visible = !!at
      if (!at) return
      mesh.position.x = at[0]
      mesh.position.z = at[1]
      mesh.scale.set(size, 1, size)
    }
    const where = (i: number | null) => (i === null || i < 0 || guests[i].gone !== undefined ? null : whereIs(guests[i].leg, t).p)
    const own = where(me)
    const marked = (i: number) => (guests[i].marked ?? 0) > t
    lay(this.arrow, arrow && this.open >= 1 ? own : null)
    this.arrow.position.y = 6.6 + Math.abs(Math.sin(time * 3)) * 0.6
    this.arrow.rotation.y = Math.sin(time * 1.5) * 0.5
    lay(rings.pick, where(pick))
    lay(rings.me, me !== null && marked(me) ? own : null)
    lay(rings.other, where(guests.findIndex((_, i) => i !== me && marked(i))))
    lay(rings.work, work > 0 ? own : null, 0.45 + work * 0.55)
    lay(rings.tap, tap && tap.age < 0.6 ? tap.at : null, 1 + (tap?.age ?? 0) * 2)
    ;(rings.tap.material as MeshBasicMaterial).opacity = tap ? Math.max(0, 1 - tap.age / 0.6) : 0
    this.bell.visible = !!bell
    if (bell) {
      const place = placeOf(bell.place)
      this.bell.position.set(place.x, 9.8 + Math.abs(Math.sin(time * 8)) * 0.7, place.y + 1)
      this.bell.rotation.z = time ? Math.sin(time * 22) * 0.35 * Math.max(0, 1 - bell.age / 3) : 0
    }
  }

  private weather(wet: boolean, dt: number): void {
    const { o, rain, bits } = this
    rain.visible = wet
    if (!this.night) this.sun.intensity = (wet ? 0.2 : 0.54) * Math.PI
    if (wet) {
      this.fall.forEach((d, i) => {
        d.y = (d.y + dt * (0.9 + d.x * 0.5)) % 1
        o.position.set(this.look.x + (d.x - 0.5) * 70, (1 - d.y) * 34, this.look.z + (d.z - 0.5) * 70)
        o.rotation.set(0, d.x * 6, 0)
        o.scale.setScalar(1)
        o.updateMatrix()
        rain.setMatrixAt(i, o.matrix)
      })
      rain.instanceMatrix.needsUpdate = true
    }
    bits.visible = this.flying.length > 0
    if (!bits.visible) return
    this.flying = this.flying.filter((b) => (b.life -= dt) > 0)
    for (let i = 0; i < BITS; i++) {
      const b = this.flying[i]
      o.scale.setScalar(b ? Math.min(1, b.life) : 0)
      if (b) {
        b.v.y -= 26 * dt
        b.p.addScaledVector(b.v, dt)
        b.p.y = Math.max(0.2, b.p.y)
        b.turn += dt * 5
        o.position.copy(b.p)
        o.rotation.set(b.turn, b.turn * 1.3, 0)
        bits.setColorAt(i, b.color)
      }
      o.updateMatrix()
      bits.setMatrixAt(i, o.matrix)
    }
    bits.instanceMatrix.needsUpdate = true
    if (bits.instanceColor) bits.instanceColor.needsUpdate = true
  }

  /** Who has walked where, in ink on the pages. */
  private trace(traces: Picture['traces']): void {
    this.lines.visible = !!traces
    this.tags.forEach((tag, i) => (tag.visible = !!traces?.[i]))
    if (!traces) return
    const { ink } = this
    ink.clearRect(0, 0, 940, 1120)
    ink.lineWidth = 8
    ink.lineJoin = ink.lineCap = 'round'
    traces.forEach(({ line, color }, i) => {
      ink.strokeStyle = color
      ink.beginPath()
      // Side by side where they went the same way.
      for (const [x, y] of line) ink.lineTo((x + PAGE) * 10 + i * 5 - 8, (y + PAGE_LONG / 2) * 10 + i * 5 - 8)
      ink.stroke()
      const [x, y] = line[line.length - 1]
      this.tags[i].position.set(x, 9 + i * 1.6, y)
    })
    this.linesMap.needsUpdate = true
    const names = traces.map((t) => t.name).join()
    if (names === this.tagged) return
    this.tagged = names
    traces.forEach(({ name, color }, i) => {
      const material = this.tags[i].material
      material.map?.dispose()
      material.map = picture(320, 84, (q) => {
        q.font = "800 46px 'Nunito Sans', sans-serif"
        const w = Math.min(316, q.measureText(name).width + 40)
        q.fillStyle = color
        q.fillRect(160 - w / 2, 6, w, 68)
        q.fillStyle = '#fff'
        q.textAlign = 'center'
        q.textBaseline = 'middle'
        q.fillText(name, 160, 42, w - 24)
      })
      material.needsUpdate = true
    })
  }

  /** A phone that cannot keep up gets a plainer picture, for good. */
  private watchPace(ms: number): void {
    if (!this.fine || ms > 250 || this.open < 1) return // a pause, not a slow frame
    this.pace += (ms - this.pace) * 0.03
    if (++this.frames < 120 || this.pace < 25) return
    this.fine = this.sun.castShadow = false
    this.resize(this.canvas.clientWidth, this.canvas.clientHeight)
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
    for (const m of this.looks) {
      m.map?.dispose()
      m.dispose()
    }
    this.sun.dispose()
    this.renderer.dispose()
  }
}
