/** The bear, the bicycle and the village in low-poly 3D. Draws a ride and knows nothing of the rules. */
import {
  BoxGeometry, BufferGeometry, CanvasTexture, CircleGeometry, Color, ColorManagement, ConeGeometry, CylinderGeometry, DirectionalLight, Float32BufferAttribute, Fog, Group, HemisphereLight,
  IcosahedronGeometry, InstancedMesh, LinearSRGBColorSpace, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, PerspectiveCamera, Scene, TorusGeometry, Vector3, WebGLRenderer,
  type Material,
} from 'three'
import { CARGO, FALL_S, thingX, type Ride } from '../../bear/ride'
import { height, LENGTH, middle, THINGS, type ThingKind } from '../../bear/road'

// The colours are those of a printed label: they are meant as written, without a conversion for light.
ColorManagement.enabled = false
const C = { sky: 0xf9cf5c, sun: 0xf6bf2f, red: 0xdc3a26, teal: 0x13706d, ink: 0x22211f, paper: 0xfff3d3, bear: 0x6b3a22, dark: 0x452416, orange: 0xee8434, mustard: 0xd9b13a, sand: 0xe2c488, nose: 0xd79a63, pink: 0xf2a48f, water: 0x5fb3ae }
type Triple = [number, number, number]
const materials = new Map<number, MeshLambertMaterial>()
const paint = (color: number) => materials.get(color) ?? materials.set(color, new MeshLambertMaterial({ color, flatShading: true })).get(color)!
const v = (x: number, y: number, z: number) => new Vector3(x, y, z)
const box = (w: number, h: number, d: number) => new BoxGeometry(w, h, d)
const tube = (a: number, b: number, h: number, n = 7) => new CylinderGeometry(a, b, h, n)
const ball = (r: number) => new IcosahedronGeometry(r, 1)
function add(geometry: BufferGeometry, color: number, parent: Object3D, at: Triple = [0, 0, 0], turn: Triple = [0, 0, 0]): Mesh {
  const mesh = new Mesh(geometry, paint(color))
  mesh.position.set(...at)
  mesh.rotation.set(...turn)
  parent.add(mesh)
  return mesh
}

/** A bar between two points, which may move. */
const ROD = tube(1, 1, 1, 6)
const UP = v(0, 1, 0)
class Bar {
  private readonly mesh: Mesh
  private readonly along = v(0, 0, 0)
  constructor(parent: Object3D, color: number, private readonly radius: number) {
    this.mesh = add(ROD, color, parent)
  }
  set(a: Vector3, b: Vector3): void {
    this.along.subVectors(b, a)
    const length = this.along.length()
    this.mesh.position.addVectors(a, b).multiplyScalar(0.5)
    this.mesh.scale.set(this.radius, length, this.radius)
    this.mesh.quaternion.setFromUnitVectors(UP, this.along.divideScalar(length || 1))
  }
}
const link = (parent: Object3D, color: number, radius: number, a: Triple, b: Triple) => new Bar(parent, color, radius).set(v(...a), v(...b))

/** Where a limb of two parts bends: towards `out`. */
function joint(a: Vector3, b: Vector3, half: number, out: Vector3): Vector3 {
  return v(0, 0, 0).addVectors(a, b).multiplyScalar(0.5).addScaledVector(out, Math.sqrt(Math.max(0, half * half - a.distanceToSquared(b) / 4)))
}

const swell = (off: number, d: number) => (Math.abs(off) - 3) * 0.055 * (1 + Math.sin(d / 19 + off))
const beside = (d: number, off: number) => v(middle(d) + off, height(d) + (Math.abs(off) < 4 ? 0 : swell(off, d) - 0.1), -d)
const chance = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5
  return s - Math.floor(s)
}

function land(scene: Scene): void {
  const edges = [-70, -34, -17, -8, -3, -2.75, 2.75, 3, 8, 17, 34, 70]
  const near = [0, 0, 0, C.mustard, C.ink, C.sand, C.ink, C.mustard]
  const position: number[] = []
  const color: number[] = []
  const point = (off: number, d: number) => [middle(d) + off, height(d) + (Math.abs(off) < 4 ? 0 : swell(off, d) - 0.05), -d]
  const long = 2.5
  for (let d = -30; d < LENGTH + 130; d += long)
    for (let i = 0; i < edges.length - 1; i++) {
      const [a, b, c, e] = [point(edges[i], d), point(edges[i + 1], d), point(edges[i + 1], d + long), point(edges[i], d + long)]
      position.push(...a, ...b, ...c, ...a, ...c, ...e)
      const field = i < 3 || i > 7
      const row = Math.floor((d + 30) / 27) * 7 + i * 8
      for (let half = 0; half < 2; half++) {
        const tint = new Color(field ? [C.orange, C.mustard, C.teal][row % 3] : near[i]).offsetHSL(0, 0, Math.sin(d * 3.1 + i * 7 + half) * 0.018)
        for (let k = 0; k < 3; k++) color.push(tint.r, tint.g, tint.b)
      }
    }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(color, 3))
  geometry.computeVertexNormals()
  scene.add(new Mesh(geometry, new MeshLambertMaterial({ vertexColors: true, flatShading: true })))
}

type Spot = [at: Vector3, size: number, turn: number]
/** The same thing in many places: one draw call for each of its parts. */
function many(scene: Scene, parts: [geometry: BufferGeometry, color: number, y: number][], spots: Spot[]): void {
  const o = new Object3D()
  for (const [geometry, color, y] of parts) {
    geometry.translate(0, y, 0)
    const mesh = new InstancedMesh(geometry, paint(color), spots.length)
    mesh.frustumCulled = false
    spots.forEach(([at, size, turn], i) => {
      o.position.copy(at)
      o.scale.setScalar(size)
      o.rotation.y = turn
      o.updateMatrix()
      mesh.setMatrixAt(i, o.matrix)
    })
    scene.add(mesh)
  }
}
function spread(step: number, from: number, to: number, seed: number, turned = false): Spot[] {
  const spots: Spot[] = []
  for (let d = -5, i = seed; d < LENGTH + 90; d += step, i++)
    for (const side of [-1, 1]) {
      const q = chance(i * 3 + side)
      spots.push([beside(d + q * step, side * (from + chance(i * 5 + side) * (to - from))), 0.8 + q * 0.5, turned ? q * 6 : 0])
    }
  return spots
}

function village(scene: Scene): void {
  many(scene, [[new ConeGeometry(0.8, 4.6, 6), C.teal, 2.7], [tube(0.12, 0.15, 0.7, 5), C.dark, 0.3]], spread(11, 8, 26, 1, true))
  many(scene, [[tube(0.035, 0.045, 1.5, 4), C.teal, 0.75], [tube(0.36, 0.3, 0.06, 9).rotateX(1.25), C.sun, 1.5], [tube(0.17, 0.17, 0.09, 7).rotateX(1.25), C.dark, 1.5]], spread(3.2, 3.5, 4.6, 50))
  many(scene, [[box(4.4, 2.2, 3.6), C.paper, 1.1], [new ConeGeometry(3.9, 2, 4).rotateY(Math.PI / 4), C.red, 3.2], [box(0.9, 1.5, 3.7), C.teal, 0.75]], spread(37, 12, 22, 90))
  const fair = new Group()
  fair.position.copy(beside(LENGTH + 4, 0))
  scene.add(fair)
  for (const x of [-3.4, 3.4]) add(tube(0.16, 0.16, 5, 6), C.red, fair, [x, 2.5, 0])
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 96
  const texture = new CanvasTexture(canvas)
  const write = () => {
    const q = canvas.getContext('2d')!
    q.fillStyle = '#dc3a26'
    q.fillRect(0, 0, 512, 96)
    q.fillStyle = '#fff3d3'
    q.font = "58px 'Dela Gothic One', sans-serif"
    q.textAlign = 'center'
    q.fillText('ЯРМАРОК', 256, 69)
    texture.needsUpdate = true
  }
  write()
  void document.fonts?.load("58px 'Dela Gothic One'", 'ЯРМАРОК').then(write, () => {})
  const sign = new Mesh(box(7.4, 1.35, 0.15), new MeshBasicMaterial({ map: texture }))
  sign.position.y = 5
  fair.add(sign)
  for (const [x, z, color] of [[-9, -10, C.red], [9, -12, C.teal], [-3, -28, C.orange]]) {
    add(tube(2.6, 2.6, 2.4, 10), C.paper, fair, [x, 1.2, z])
    add(new ConeGeometry(3.3, 2.6, 10), color, fair, [x, 3.6, z])
  }
}

function shadow(wide: number, long: number): Mesh {
  const mesh = new Mesh(new CircleGeometry(1, 14), new MeshBasicMaterial({ color: C.ink, transparent: true, opacity: 0.28, depthWrite: false }))
  mesh.rotation.x = -Math.PI / 2
  mesh.scale.set(wide, long, 1)
  mesh.position.y = 0.03
  return mesh
}

const DOLLS: Record<ThingKind, () => Group> = {
  bale() {
    const g = new Group()
    add(tube(0.62, 0.62, 1.05, 10).rotateZ(Math.PI / 2), C.sun, g, [0, 0.6, 0])
    for (const x of [-0.53, 0.53]) add(tube(0.4, 0.4, 0.03, 10).rotateZ(Math.PI / 2), C.orange, g, [x, 0.6, 0])
    g.add(shadow(0.8, 0.75))
    return g
  },
  puddle() {
    const g = new Group()
    const water = new Mesh(new CircleGeometry(1.15, 9), new MeshBasicMaterial({ color: C.water }))
    water.rotation.x = -Math.PI / 2
    water.position.y = 0.05
    water.scale.y = 0.75
    g.add(water)
    return g
  },
  goose() {
    const g = new Group()
    add(ball(0.27), C.paper, g, [0, 0.42, 0]).scale.set(1.35, 0.85, 0.85)
    link(g, C.paper, 0.06, [0.28, 0.5, 0], [0.36, 0.92, 0])
    add(ball(0.1), C.paper, g, [0.38, 0.96, 0])
    add(new ConeGeometry(0.05, 0.18, 4).rotateZ(-Math.PI / 2), C.red, g, [0.53, 0.94, 0])
    for (const z of [-0.08, 0.08]) link(g, C.red, 0.02, [0, 0.25, z], [0, 0, z])
    g.add(shadow(0.4, 0.28))
    return g
  },
}

/** The beehive, the honey and the cake, from below up, each with its height. */
function load(): [Group, number][] {
  const hive = new Group()
  add(tube(0.17, 0.23, 0.16, 9), C.sun, hive, [0, 0.08, 0])
  add(tube(0.08, 0.17, 0.13, 9), C.mustard, hive, [0, 0.22, 0])
  const honey = new Group()
  add(tube(0.17, 0.12, 0.22, 8), C.teal, honey, [0, 0.11, 0])
  add(tube(0.13, 0.13, 0.05, 8), C.paper, honey, [0, 0.24, 0])
  const cake = new Group()
  add(tube(0.2, 0.2, 0.11, 9), C.pink, cake, [0, 0.055, 0])
  add(tube(0.13, 0.13, 0.08, 9), C.paper, cake, [0, 0.15, 0])
  add(tube(0.015, 0.015, 0.1, 4), C.red, cake, [0, 0.24, 0])
  return [[hive, 0.29], [honey, 0.27], [cake, 0.3]]
}

interface Loose {
  o: Object3D
  speed: Vector3
  spin: number
  life: number
}

export class BearScene {
  private readonly renderer: WebGLRenderer
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(58, 1, 0.1, 170)
  // Forward is -z, right is +x; the origin is on the road between the wheels.
  private readonly rig = new Group()
  private readonly tilt = new Group()
  private readonly bars = new Group()
  private readonly torso = new Group()
  private readonly head = new Group()
  private readonly hat = new Group()
  private readonly wheels: Group[]
  private readonly limbs
  private readonly stack = load()
  private readonly things: Object3D[]
  private readonly sun: Mesh
  private loose: Loose[] = []
  private before: Ride | null = null
  private last = 0
  private readonly eye = v(0, 0, 0)
  private readonly look = v(0, 0, 0)

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' })
    this.renderer.outputColorSpace = LinearSRGBColorSpace
    const { scene, rig, tilt, bars, torso, head, hat } = this
    scene.background = new Color(C.sky)
    scene.fog = new Fog(C.sky, 45, 125)
    scene.add(new HemisphereLight(0xffffff, 0xd9a066, 0.72 * Math.PI))
    const light = new DirectionalLight(0xffffff, 0.55 * Math.PI)
    light.position.set(-4, 7, 3)
    scene.add(light)
    land(scene)
    village(scene)
    this.sun = new Mesh(new CircleGeometry(15, 28), new MeshBasicMaterial({ color: C.red, fog: false }))
    scene.add(this.sun)
    this.things = THINGS.map(({ kind }) => DOLLS[kind]())
    scene.add(...this.things)

    scene.add(rig)
    rig.rotation.order = 'YXZ'
    rig.add(tilt, shadow(0.55, 1.15))
    const rim = new TorusGeometry(0.36, 0.055, 5, 16).rotateY(Math.PI / 2)
    const wheel = (parent: Object3D, z: number) => {
      const w = new Group()
      w.position.set(0, 0.41, z)
      add(rim, C.ink, w)
      for (let i = 0; i < 3; i++) add(box(0.03, 0.7, 0.03), C.paper, w, [0, 0, 0], [(i * Math.PI) / 3, 0, 0])
      add(tube(0.06, 0.06, 0.16, 6).rotateZ(Math.PI / 2), C.sun, w)
      parent.add(w)
      return w
    }
    bars.position.set(0, 0, -0.55)
    tilt.add(bars)
    this.wheels = [wheel(tilt, 0.65), wheel(bars, -0.12)]
    const frame: [Triple, Triple][] = [[[0, 0.41, 0.65], [0, 0.4, 0.05]], [[0, 0.4, 0.05], [0, 0.95, -0.45]], [[0, 0.92, 0.22], [0, 0.93, -0.43]], [[0, 0.41, 0.65], [0, 0.92, 0.22]], [[0, 0.4, 0.05], [0, 0.98, 0.25]]]
    for (const [a, b] of frame) link(tilt, C.red, 0.04, a, b)
    link(bars, C.red, 0.04, [0, 0.41, -0.12], [0, 1.15, 0.08])
    link(bars, C.ink, 0.035, [-0.36, 1.2, 0.12], [0.36, 1.2, 0.12])
    for (const x of [-0.36, 0.36]) add(ball(0.075), C.bear, bars, [x, 1.2, 0.12])
    add(ball(0.08), C.sun, bars, [0, 1.12, -0.06])
    add(box(0.24, 0.08, 0.34), C.ink, tilt, [0, 1, 0.27])
    add(box(0.62, 0.05, 0.55), C.dark, tilt, [0, 0.86, 0.82])
    for (const side of [-1, 1]) {
      add(box(0.04, 0.16, 0.55), C.dark, tilt, [side * 0.31, 0.94, 0.82])
      link(tilt, C.ink, 0.025, [side * 0.2, 0.85, 0.9], [side * 0.05, 0.41, 0.67])
    }

    torso.position.set(0, 1.02, 0.2)
    tilt.add(torso)
    add(ball(0.4), C.bear, torso, [0, 0.3, -0.06]).scale.set(0.92, 1.12, 0.85)
    add(ball(0.415), C.red, torso, [0, 0.33, -0.01]).scale.set(0.93, 0.95, 0.82)
    add(ball(0.09), C.bear, torso, [0, 0.02, 0.3])
    head.position.set(0, 0.88, -0.14)
    torso.add(head)
    add(ball(0.27), C.bear, head)
    for (const x of [-0.2, 0.2]) add(ball(0.09), C.bear, head, [x, 0.2, 0])
    add(ball(0.14), C.nose, head, [0, -0.06, -0.23])
    add(tube(0.4, 0.42, 0.035, 11), C.sun, hat)
    add(tube(0.19, 0.24, 0.2, 9), C.sun, hat, [0, 0.11, 0])
    add(tube(0.245, 0.25, 0.06, 9), C.red, hat, [0, 0.05, 0])
    this.limbs = [-1, 1].map((side) => ({
      side,
      thigh: new Bar(tilt, C.bear, 0.115), shin: new Bar(tilt, C.bear, 0.095), foot: add(box(0.15, 0.09, 0.26), C.dark, tilt), crank: new Bar(tilt, C.ink, 0.025),
      upper: new Bar(tilt, C.bear, 0.09), lower: new Bar(tilt, C.bear, 0.075),
    }))
    this.dress()
  }

  resize(width: number, high: number): void {
    if (!width || !high) return
    this.renderer.setPixelRatio(Math.min(1.5, devicePixelRatio || 1))
    this.renderer.setSize(width, high, false)
    this.camera.aspect = width / high
    this.camera.fov = width < high ? 62 : 50
    this.camera.updateProjectionMatrix()
  }

  dispose(): void {
    this.scene.traverse((o) => {
      if (!(o instanceof Mesh)) return
      if (o.geometry !== ROD) o.geometry.dispose()
      const material = o.material as Material & { map?: CanvasTexture }
      material.map?.dispose()
      material.dispose()
    })
    this.renderer.dispose()
  }

  /** Puts the hat and the load back on. */
  private dress(): void {
    for (const { o } of this.loose) this.scene.remove(o)
    this.loose = []
    this.head.add(this.hat)
    this.hat.position.set(0, 0.19, 0.02)
    this.hat.rotation.set(0.12, 0, 0)
    for (const [o] of this.stack) this.tilt.add(o)
  }

  private throwOff(o: Object3D, side: number, up: number, v0: number): void {
    this.scene.attach(o)
    this.loose.push({ o, speed: v(side, up, -v0 * 0.6), spin: side * 1.5, life: 4 })
  }

  /** What has happened since the last frame is seen in the numbers. */
  private follow(s: Ride): void {
    const { before } = this
    this.before = s
    if (!before) return
    if (s.t < before.t - 1) return this.dress()
    for (let i = s.cargo; i < before.cargo && i < CARGO; i++) this.throwOff(this.stack[i][0], (s.falls > before.falls ? s.side : Math.sign(s.sway) || 1) * 2, 3 + i, s.v)
    if (s.falls > before.falls) this.throwOff(this.hat, s.side * 1.5, 5, s.v)
    if (before.down > 0 && s.down <= 0) {
      this.loose = this.loose.filter(({ o }) => o !== this.hat)
      this.head.add(this.hat)
      this.hat.position.set(0, 0.19, 0.02)
      this.hat.rotation.set(0.12, 0, 0)
    }
    for (const i of s.hit) if (THINGS[i].kind === 'goose' && !before.hit.includes(i)) this.throwOff(this.things[i], Math.sign(this.things[i].position.x - s.x) * 4, 6, s.v)
  }

  private fly(dt: number): void {
    this.loose = this.loose.filter((l) => {
      const { o, speed } = l
      speed.y -= 12 * dt
      o.position.addScaledVector(speed, dt)
      o.rotation.z += l.spin * dt
      const ground = height(-o.position.z) + 0.08
      if (o.position.y < ground) {
        o.position.y = ground
        speed.set(speed.x * 0.7, speed.y * -0.35, speed.z * 0.7)
        l.spin *= 0.6
      }
      if ((l.life -= dt) > 0) return true
      // Left behind on the road.
      return false
    })
  }

  draw(s: Ride, now: number, calm: boolean): void {
    const dt = Math.min(0.05, (now - this.last) / 1000)
    this.last = now
    this.follow(s)
    this.fly(dt)
    const { rig, tilt, bars, torso, head } = this
    const ground = height(s.d)
    // Down quickly, up again at the end of the rest.
    const lying = s.down > 0 ? Math.min(1, (FALL_S - s.down) / 0.35, s.down / 0.4) : 0
    const roll = lying ? s.side * 1.5 * lying : s.w + s.bars * s.v * 0.045
    rig.position.set(s.x, ground, -s.d)
    rig.rotation.set(Math.atan(height(s.d + 0.6) - height(s.d - 0.6)) / 1.2, -s.dir, 0)
    tilt.rotation.z = -roll
    tilt.position.y = lying * 0.28
    bars.rotation.y = -s.bars * 0.6
    for (const w of this.wheels) w.rotation.x = -s.d / 0.41
    torso.rotation.set(-0.16 - s.push * 0.06, 0, roll * 0.45 - s.bars * 0.1 - s.body * 0.5)
    head.rotation.set(0.1, -s.bars * 0.5, roll * 0.35)
    for (const g of [tilt, torso, bars]) g.updateMatrix()

    for (const l of this.limbs) {
      const angle = s.crank - Math.PI / 2 + (l.side > 0 ? Math.PI : 0)
      const hip = v(l.side * 0.16, 1.02, 0.16)
      const foot = v(l.side * 0.17, 0.46 - Math.sin(angle) * 0.17, 0.05 - Math.cos(angle) * 0.17)
      l.foot.position.copy(foot)
      l.crank.set(v(l.side * 0.06, 0.4, 0.05), v(foot.x, foot.y - 0.05, foot.z))
      const knee = joint(hip, foot, 0.4, v(l.side * 0.25, 0.35, -0.9).normalize())
      l.thigh.set(hip, knee)
      l.shin.set(knee, foot)
      const shoulder = v(l.side * 0.33, 0.52, -0.08).applyMatrix4(torso.matrix)
      const grip = v(l.side * 0.36, 1.2, 0.12).applyMatrix4(bars.matrix)
      const elbow = joint(shoulder, grip, 0.33, v(l.side * 0.85, -0.5, 0.1).normalize())
      l.upper.set(shoulder, elbow)
      l.lower.set(elbow, grip)
    }
    let y = 0.89
    this.stack.forEach(([o, tall], i) => {
      if (i >= s.cargo) return
      o.position.set(s.sway * (i + 0.6) * 0.21 * (i + 1), y, 0.82)
      o.rotation.set(0, 0, -s.sway * (i + 1) * 0.45)
      y += tall
    })

    this.things.forEach((g, i) => {
      const { kind, d } = THINGS[i]
      if (kind === 'goose' && s.hit.includes(i)) {
        g.visible = this.loose.some(({ o }) => o === g)
        return
      }
      g.visible = d > s.d - 8 && d < s.d + 110
      if (!g.visible) return
      const x = thingX(s, i)
      if (kind === 'goose') {
        g.rotation.set(0, x >= g.position.x ? 0 : Math.PI, Math.sin(now / 80) * 0.08)
      }
      g.position.set(x, height(d), -d)
    })

    const tall = this.camera.aspect < 1
    const back = tall ? 5.1 : 4.6
    const dir = s.dir * 0.75
    const d = s.d - Math.cos(dir) * back
    const eye = v(s.x - Math.sin(dir) * back + 0.35, Math.max(height(d), ground) + 2.75, -d)
    const look = v(s.x + Math.sin(dir) * 6, ground + (tall ? 1.05 : 0.9), -s.d - Math.cos(dir) * 6)
    // A calm camera is fixed to the road, not to every sway.
    const near = calm || this.eye.distanceTo(eye) > 12 ? 1 : 1 - Math.exp(-9 * dt)
    this.eye.lerp(eye, near)
    this.look.lerp(look, near)
    this.camera.position.copy(this.eye)
    this.camera.lookAt(this.look)
    this.sun.position.set(this.eye.x + 22, this.eye.y + 22, this.eye.z - 150)
    this.renderer.render(this.scene, this.camera)
  }
}
