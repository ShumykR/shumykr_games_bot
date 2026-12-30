/** The bear, the bicycle and the village in low-poly 3D. Draws a ride and knows nothing of the rules. */
import {
  BoxGeometry, BufferGeometry, CanvasTexture, CircleGeometry, Color, ColorManagement, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, Float32BufferAttribute, Fog, Group, HemisphereLight,
  IcosahedronGeometry, InstancedMesh, LinearSRGBColorSpace, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, PerspectiveCamera, Scene, TorusGeometry, Vector3, WebGLRenderer,
  type Material,
} from 'three'
import { CARGO, FALL_S, thingX, type Ride } from '../../bear/ride'
import { BRIDGE, isAnimal, LENGTH, smooth, type Ground, type Place, type Road, type ThingKind } from '../../bear/road'

// The colours are those of a printed label: they are meant as written, without a conversion for light.
ColorManagement.enabled = false
const C = { sky: 0xf9cf5c, sun: 0xf6bf2f, red: 0xdc3a26, teal: 0x13706d, ink: 0x22211f, paper: 0xfff3d3, bear: 0x7d4728, dark: 0x452416, snout: 0xc98a55, grass: 0x93ad4c, path: 0xc4b265, stone: 0x9a917f, honey: 0xe09a24, wood: 0x9a6236, orange: 0xee8434, mustard: 0xd9b13a, sand: 0xe2c488, pink: 0xf2a48f, water: 0x5fb3ae }
type Triple = [number, number, number]
const materials = new Map<number, MeshLambertMaterial>()
const paint = (color: number) => materials.get(color) ?? materials.set(color, new MeshLambertMaterial({ color, flatShading: true })).get(color)!
const v = (x: number, y: number, z: number) => new Vector3(x, y, z)
const box = (w: number, h: number, d: number) => new BoxGeometry(w, h, d)
const tube = (a: number, b: number, h: number, n = 7) => new CylinderGeometry(a, b, h, n)
const ball = (r: number) => new IcosahedronGeometry(r, 1)
const pebble = (r: number) => new IcosahedronGeometry(r, 0) // of which there are many
function add(geometry: BufferGeometry, color: number, parent: Object3D, at: Triple = [0, 0, 0], turn: Triple = [0, 0, 0]): Mesh {
  const mesh = new Mesh(geometry, paint(color))
  mesh.position.set(...at)
  mesh.rotation.set(...turn)
  mesh.castShadow = mesh.receiveShadow = true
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

/** How high the land is above the road beside it. A swamp is flat, and a river has cut its bed. */
function lie({ sections, river }: Road, off: number, d: number): number {
  const swamp = sections.find((s) => s.place === 'swamp')!
  const flat = smooth((d - swamp.from + 8) / 16) * smooth((swamp.to + 8 - d) / 16)
  const swell = Math.abs(off) < 4 ? 0 : (Math.abs(off) - 3) * 0.055 * (1 + Math.sin(d / 19 + off)) * (1 - 0.9 * flat) - 0.05
  return swell - 2.6 * smooth((BRIDGE - Math.abs(d - river)) / 5)
}
const beside = (road: Road, d: number, off: number) => v(road.middle(d) + off, road.height(d) + lie(road, off, d) - (Math.abs(off) < 4 ? 0 : 0.05), -d)
const along = ({ middle }: Road, d: number) => -Math.atan(middle(d + 0.5) - middle(d - 0.5))
const chance = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5
  return s - Math.floor(s)
}

/** What the strips across the road look like on each ground: the edge, the outer strips, the wheel tracks, the middle. `step` breaks them up. */
const COVER: Record<Ground, (step: number, strip: number) => { edge: number; road: number; verge: number }> = {
  asphalt: () => ({ edge: C.ink, road: 0x9b9484, verge: C.mustard }),
  dirt: (step, strip) => ({ edge: 0xa9773f, road: Math.abs(strip) === 1 ? 0xb27f47 : step % 5 ? 0xcf9d60 : 0xc6945a, verge: C.mustard }),
  cobbles: () => ({ edge: C.ink, road: 0x857a68, verge: C.mustard }), // the joints; `details` lays the stones
  meadow: (_, strip) => ({ edge: C.grass, road: Math.abs(strip) === 2 ? C.grass : C.path, verge: C.grass }),
  planks: () => ({ edge: 0x5d8f86, road: 0x5d8f86, verge: 0x5d8f86 }), // the bed of the river; the bridge is laid over it
  gravel: (step, strip) => ({ edge: 0xb3a582, road: (step + strip) % 2 ? 0xd6caad : 0xd3c7a9, verge: C.mustard }),
}

/** The fields on both sides. */
const FIELDS: Record<Place, readonly number[]> = {
  village: [C.orange, C.mustard, C.teal],
  sunflowers: [C.mustard, 0xc79f2c, 0x8f9f3f],
  swamp: [0x7f9a55, 0x5f8a5a, 0x3f7d6b],
  bridge: [C.grass, C.mustard, 0x7f9a55],
  hill: [0xb5b04a, C.grass, C.orange],
  fair: [C.mustard, C.orange, C.sand],
}

function land(scene: Scene, road: Road): void {
  const { middle, height, surfaceAt, sectionAt } = road
  const edges = [-70, -34, -17, -8, -3, -2.75, -1.55, -0.55, 0.55, 1.55, 2.75, 3, 8, 17, 34, 70]
  const position: number[] = []
  const color: number[] = []
  const point = (off: number, d: number) => [middle(d) + off, height(d) + lie(road, off, d), -d]
  const long = 1.25
  for (let d = -30, step = 0; d < LENGTH + 130; d += long, step++)
    for (let i = 0; i < edges.length - 1; i++) {
      const [a, b, c, e] = [point(edges[i], d), point(edges[i + 1], d), point(edges[i + 1], d + long), point(edges[i], d + long)]
      position.push(...a, ...b, ...c, ...a, ...c, ...e)
      const across = i - 7 // 0 is the middle of the road
      const cover = COVER[surfaceAt(d + long / 2).kind](step, across)
      const row = Math.floor((d + 30) / 27) * 7 + i * 8
      const flat = Math.abs(across) > 4 ? FIELDS[sectionAt(d).place][row % 3] : Math.abs(across) === 4 ? cover.verge : Math.abs(across) === 3 ? cover.edge : cover.road
      for (let half = 0; half < 2; half++) {
        const tint = new Color(flat).offsetHSL(0, 0, Math.sin(d * 3.1 + i * 7 + half) * 0.018)
        for (let k = 0; k < 3; k++) color.push(tint.r, tint.g, tint.b)
      }
    }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(color, 3))
  geometry.computeVertexNormals()
  const ground = new Mesh(geometry, new MeshLambertMaterial({ vertexColors: true, flatShading: true }))
  ground.receiveShadow = true
  scene.add(ground)
}

type Spot = [at: Vector3, size: number, turn: number]
const STRETCH = 120 // metres: what is behind the bear or beyond the fog is not drawn
/** The same thing in many places: one draw call for each of its parts on each stretch of the road. */
function many(scene: Object3D, parts: [geometry: BufferGeometry, color: number, y: number][], spots: Spot[], tall = false): void {
  const stretches = new Map<number, Spot[]>()
  for (const spot of spots) {
    const n = Math.floor(-spot[0].z / STRETCH)
    stretches.get(n)?.push(spot) ?? stretches.set(n, [spot])
  }
  const o = new Object3D()
  for (const [geometry, color, y] of parts) {
    geometry.translate(0, y, 0)
    for (const near of stretches.values()) {
      const mesh = new InstancedMesh(geometry, paint(color), near.length)
      near.forEach(([at, size, turn], i) => {
        o.position.copy(at)
        o.scale.setScalar(size)
        o.rotation.y = turn
        o.updateMatrix()
        mesh.setMatrixAt(i, o.matrix)
      })
      mesh.castShadow = tall
      mesh.receiveShadow = true
      scene.add(mesh)
    }
  }
}
/** Places on both sides of the road in one part of it, never in the river. */
function spread(road: Road, place: Place, step: number, from: number, to: number, seed: number, turned = false): Spot[] {
  const spots: Spot[] = []
  const part = road.sections.find((s) => s.place === place)!
  const [begin, end] = [place === 'village' ? -12 : part.from, place === 'fair' ? LENGTH + 80 : part.to]
  for (let d = begin, i = seed; d < end; d += step, i++)
    for (const side of [-1, 1]) {
      const q = chance(i * 3 + side)
      const at = d + q * step
      if (Math.abs(at - road.river) > BRIDGE + 2) spots.push([beside(road, at, side * (from + chance(i * 5 + side) * (to - from))), 0.8 + q * 0.5, turned ? q * 6 : along(road, at)])
    }
  return spots
}

/** Small things that tell one ground from another: lines, pebbles, tufts and flowers. */
function details(scene: Scene, road: Road): void {
  const { surfaces } = road
  const on = (kind: Ground, step: number, from: number, to: number, seed: number): Spot[] => {
    const spots: Spot[] = []
    surfaces.forEach((s, i) => {
      if (s.kind !== kind) return
      const end = surfaces[i + 1]?.from ?? LENGTH + 40
      for (let d = Math.max(-10, s.from), n = seed + i * 1000; d < end; d += step, n++) {
        const off = (from + chance(n) * (to - from)) * (chance(n * 7) < 0.5 ? -1 : 1)
        spots.push([beside(road, d + chance(n * 3) * step, off), 0.6 + chance(n * 11) * 0.8, chance(n * 13) * 6])
      }
    })
    return spots
  }
  const dashes: Spot[] = []
  surfaces.forEach((s, i) => {
    if (s.kind !== 'asphalt') return
    for (let d = Math.max(-8, s.from + 2); d < (surfaces[i + 1]?.from ?? LENGTH + 40) - 2; d += 4) dashes.push([beside(road, d, 0), 1, along(road, d)])
  })
  many(scene, [[box(0.15, 0.02, 1.5), C.paper, 0.02]], dashes)
  // Cobbles: rows of flat stones in three colours.
  const stones: [Spot[], Spot[], Spot[]] = [[], [], []]
  surfaces.forEach((s, i) => {
    if (s.kind !== 'cobbles') return
    for (let d = s.from + 0.25, row = 0; d < (surfaces[i + 1]?.from ?? LENGTH + 40); d += 0.5, row++)
      for (let k = 0; k < 9; k++) {
        const off = -2.45 + k * 0.6 + (row % 2) * 0.1
        stones[Math.floor(chance(row * 9 + k) * 3)].push([beside(road, d, off), 1, along(road, d)])
      }
  })
  stones.forEach((spots, i) => many(scene, [[new CircleGeometry(0.33, 6).rotateX(-Math.PI / 2).scale(0.93, 1, 0.76), [0xbdb199, 0xaca08a, 0xcbc0aa][i], 0.03]], spots))
  many(scene, [[pebble(0.07), C.stone, 0.03]], [...on('gravel', 0.35, 0.2, 2.9, 3000), ...on('dirt', 0.9, 1.6, 2.9, 5000)])
  many(scene, [[new ConeGeometry(0.1, 0.4, 4), 0x6f9440, 0.16]], [...on('meadow', 0.18, 1.6, 7.5, 7000), ...on('dirt', 0.8, 2.9, 4, 8000)])
  for (const [seed, color] of [[9000, C.red], [9500, C.paper], [9900, C.pink]]) many(scene, [[tube(0.015, 0.015, 0.3, 3), 0x6f9440, 0.15], [pebble(0.07), color, 0.32]], on('meadow', 1.4, 1.8, 7.5, seed))
}

/** A plain disc of water lying on the land. */
function water(scene: Object3D, geometry: BufferGeometry, color: number, at: Vector3): void {
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ color }))
  mesh.position.copy(at)
  scene.add(mesh)
}

/** What each part of the road is known by. Returns the sails of the windmill, which turn. */
function places(scene: Scene, road: Road): Group {
  const poplar = (spots: Spot[]) => many(scene, [[new ConeGeometry(0.8, 4.6, 6), C.teal, 2.7], [tube(0.12, 0.15, 0.7, 5), C.dark, 0.3]], spots, true)
  const flower = (spots: Spot[]) => many(scene, [[tube(0.035, 0.045, 1.5, 3), C.teal, 0.75], [tube(0.36, 0.3, 0.06, 7).rotateX(1.25), C.sun, 1.5], [tube(0.17, 0.17, 0.09, 5).rotateX(1.25), C.dark, 1.5]], spots, true)
  const house = (spots: Spot[]) => many(scene, [[box(4.4, 2.2, 3.6), C.paper, 1.1], [new ConeGeometry(3.9, 2, 4).rotateY(Math.PI / 4), C.red, 3.2], [box(0.9, 1.5, 3.7), C.teal, 0.75], [box(4.5, 0.8, 0.8), C.teal, 1.35]], spots, true)
  const reed = (spots: Spot[]) => many(scene, [[new ConeGeometry(0.05, 1.5, 4), 0x6f9440, 0.7], [tube(0.06, 0.06, 0.32, 5), C.dark, 1.35]], spots)
  const row = (from: number, to: number, step: number, off: number): Spot[] => {
    const spots: Spot[] = []
    for (let d = from; d < to; d += step) for (const side of [-1, 1]) spots.push([beside(road, d, side * off), 1, along(road, d)])
    return spots
  }
  const [village, , , , , fairground] = road.sections

  house(spread(road, 'village', 17, 10, 17, 90))
  poplar([...spread(road, 'village', 9, 9, 28, 1, true), ...spread(road, 'bridge', 11, 9, 28, 1, true), ...spread(road, 'fair', 14, 16, 30, 1, true)])
  flower(spread(road, 'village', 6, 5.5, 7, 50))
  many(scene, [[box(0.07, 0.07, 1.62), C.wood, 0.7], [box(0.07, 0.07, 1.62), C.wood, 0.4], [box(0.12, 0.95, 0.12), C.dark, 0.45]], row(-12, village.to - 6, 1.6, 4.4), true)

  flower([...spread(road, 'sunflowers', 1.5, 3.3, 6, 300), ...spread(road, 'sunflowers', 1.5, 6, 11, 700)])
  poplar(spread(road, 'sunflowers', 19, 18, 32, 40, true))

  // Willows round the ponds, and reeds.
  for (const [at, size] of spread(road, 'swamp', 11, 8, 17, 1200)) {
    water(scene, new CircleGeometry(3.4 * size, 9).rotateX(-Math.PI / 2), C.water, at.setY(at.y + 0.2))
    water(scene, new CircleGeometry(1.3 * size, 7).rotateX(-Math.PI / 2), 0x86cbc6, v(at.x + 0.7, at.y + 0.02, at.z - 0.5))
  }
  reed([...spread(road, 'swamp', 0.9, 5, 8, 1400, true), ...spread(road, 'swamp', 2, 8, 20, 1700, true)])
  many(scene, [[new IcosahedronGeometry(1.7, 1).scale(1, 0.85, 1), 0x5a8f55, 3], [new ConeGeometry(1.9, 2.2, 8, 1, true), 0x4c7f4c, 1.9], [tube(0.2, 0.28, 2, 6), C.dark, 1]], spread(road, 'swamp', 17, 10, 24, 1900, true), true)

  // The river, and the bridge over it.
  const { river } = road
  const bed = road.height(river) - 1.35
  water(scene, box(150, 0.05, 2 * BRIDGE + 1), C.water, v(road.middle(river), bed, -river))
  for (let i = 0; i < 16; i++) water(scene, box(3 + chance(i) * 4, 0.06, 0.16), 0x9bd6cf, v((chance(i * 3) - 0.5) * 46, bed + 0.02, -river + (chance(i * 7) - 0.5) * 24))
  const deck: Spot[] = []
  for (let d = river - BRIDGE - 0.4; d < river + BRIDGE + 0.4; d += 0.5) deck.push([v(road.middle(d), road.height(d), -d), 1, (chance(d) - 0.5) * 0.03])
  many(scene, [[box(3.5, 0.12, 0.45), C.wood, -0.04]], deck.filter((_, i) => i % 3), true)
  many(scene, [[box(3.6, 0.12, 0.45), 0xb07a48, -0.04]], deck.filter((_, i) => i % 3 === 0), true)
  const posts: Spot[] = []
  for (let d = river - BRIDGE; d <= river + BRIDGE; d += 5) for (const side of [-1, 1]) posts.push([v(side * 1.85, road.height(d), -d), 1, 0])
  many(scene, [[tube(0.1, 0.12, 3.4, 6), C.dark, -1.1], [pebble(0.15), C.red, 0.68]], posts, true)
  for (const side of [-1, 1]) add(box(0.12, 0.14, 2 * BRIDGE + 1), C.red, scene, [side * 1.8, road.height(river) + 0.08, -river])
  const boat = new Group()
  boat.position.set(-9, bed + 0.15, -river - 3)
  boat.rotation.y = 0.5
  add(tube(0.9, 0.5, 0.6, 4).rotateY(Math.PI / 4).scale(2.2, 1, 0.8), C.red, boat)
  add(box(0.25, 0.08, 1.1), C.paper, boat, [0, 0.32, 0])
  scene.add(boat)
  reed(spread(road, 'bridge', 1.6, 4.5, 14, 2200, true).filter(([at]) => Math.abs(-at.z - river) < BRIDGE + 14))

  // Firs and haystacks up the hill, and a windmill on the top.
  many(scene, [[new ConeGeometry(1.5, 2.4, 7), C.teal, 1.9], [new ConeGeometry(1.05, 2, 7), 0x1c827c, 3.2], [tube(0.16, 0.2, 0.8, 5), C.dark, 0.35]], spread(road, 'hill', 6, 7, 28, 2500, true), true)
  many(scene, [[new IcosahedronGeometry(1.15, 1).scale(1, 1.15, 1), C.sun, 0.8]], spread(road, 'hill', 15, 5.5, 9, 2700, true), true)
  const mill = new Group()
  mill.position.copy(beside(road, road.top, 11))
  mill.rotation.y = -0.35
  add(tube(1.3, 2, 5.4, 8), C.paper, mill, [0, 2.6, 0])
  add(new ConeGeometry(1.7, 1.6, 8), C.red, mill, [0, 6.1, 0])
  add(box(0.9, 1.6, 0.2), C.teal, mill, [0, 0.8, 1.9])
  const sails = new Group()
  sails.position.set(0, 5, 1.75)
  for (let i = 0; i < 4; i++) {
    const arm = new Group()
    arm.rotation.z = (i * Math.PI) / 2
    add(box(0.12, 3.5, 0.1), C.dark, arm, [0, 1.75, 0])
    add(box(0.75, 2.5, 0.05), C.paper, arm, [0.4, 2.1, 0])
    sails.add(arm)
  }
  mill.add(sails)
  scene.add(mill)

  // Stalls and strings of flags on the way to the gate.
  const stalls = spread(road, 'fair', 9, 9, 10.5, 3000).filter(([at]) => Math.abs(-at.z - LENGTH) > 3)
  many(scene, [[box(2.6, 1, 1.6), C.wood, 0.5], [box(0.1, 2.4, 1.5), C.dark, 1.2]], stalls, true)
  ;[C.red, C.teal, C.sun].forEach((color, i) => many(scene, [[new ConeGeometry(2.3, 1.1, 4).rotateY(Math.PI / 4), color, 2.8]], stalls.filter((_, k) => k % 3 === i), true))
  const flags: [Spot[], Spot[], Spot[]] = [[], [], []]
  for (let d = fairground.from + 12; d < LENGTH - 8; d += 13) {
    const at = beside(road, d, 0)
    for (const side of [-1, 1]) add(tube(0.07, 0.09, 4.6, 5), C.dark, scene, [at.x + side * 3.6, at.y + 2.3, at.z])
    for (let i = 0; i <= 10; i++) flags[i % 3].push([v(at.x - 3.6 + i * 0.72, at.y + 4.35 - 0.7 * Math.sin((i / 10) * Math.PI), at.z), 1, 0])
  }
  flags.forEach((spots, i) => many(scene, [[new ConeGeometry(0.2, 0.42, 3).rotateX(Math.PI), [C.red, C.paper, C.teal][i], 0]], spots))
  return sails
}

/** Those who have come to the fair, in groups that hop by turns. */
function crowd(scene: Scene, road: Road): Group[] {
  return [C.red, C.teal, C.paper, C.pink].map((color, i) => {
    const group = new Group()
    const spots = [0, 1].flatMap((lane) => spread(road, 'fair', 4.4, 3.9 + lane * 1.2, 5 + lane * 1.2, 4000 + i * 200 + lane * 90)).filter(([at]) => -at.z > LENGTH - 48 && -at.z < LENGTH + 24)
    const arms = new TorusGeometry(0.4, 0.05, 3, 5, Math.PI).rotateZ(Math.PI)
    many(group, [[new ConeGeometry(0.36, 1.15, 7), color, 0.57], [pebble(0.21), C.sand, 1.27], [arms, C.sand, 1.24], [new ConeGeometry(0.22, 0.2, 7), [C.sun, C.red, C.teal, C.dark][i], 1.46]], spots, true)
    scene.add(group)
    return group
  })
}

function gate(scene: Scene, road: Road): void {
  const fair = new Group()
  fair.position.copy(beside(road, LENGTH + 1.5, 0))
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
  for (const [x, z, color] of [[-11, -14, C.red], [11, -16, C.teal], [-3, -36, C.orange]]) {
    add(tube(2.6, 2.6, 2.4, 10), C.paper, fair, [x, 1.2, z])
    add(new ConeGeometry(3.3, 2.6, 10), color, fair, [x, 3.6, z])
  }
}

/** A plain spot under a thing, for a phone that is too slow for real shadows. */
function shadow(wide: number, long: number): Mesh {
  const mesh = new Mesh(new CircleGeometry(1, 14), new MeshBasicMaterial({ color: C.ink, transparent: true, opacity: 0.28, depthWrite: false }))
  mesh.rotation.x = -Math.PI / 2
  mesh.scale.set(wide, long, 1)
  mesh.position.y = 0.03
  mesh.name = 'spot'
  mesh.visible = false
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
    for (const [size, color, y] of [[1.25, 0x8a7a5c, 0.03], [1.12, C.water, 0.04], [0.6, 0x86cbc6, 0.05]]) {
      const water = new Mesh(new CircleGeometry(size, 9), new MeshBasicMaterial({ color }))
      water.rotation.x = -Math.PI / 2
      water.position.set(size === 0.6 ? 0.25 : 0, y, size === 0.6 ? -0.15 : 0)
      water.scale.y = 0.75
      g.add(water)
    }
    return g
  },
  hole() {
    const g = new Group()
    for (const [size, color, y] of [[0.72, 0x7b5a36, 0.03], [0.56, 0x3a2b1d, 0.04]]) {
      const pit = new Mesh(new CircleGeometry(size, 8), new MeshBasicMaterial({ color }))
      pit.rotation.x = -Math.PI / 2
      pit.position.y = y
      g.add(pit)
    }
    for (let i = 0; i < 7; i++) add(ball(0.07 + chance(i) * 0.05), 0x8f6b42, g, [Math.cos(i * 0.9) * 0.72, 0.03, Math.sin(i * 0.9) * 0.7])
    return g
  },
  stones() {
    const g = new Group()
    for (let i = 0; i < 9; i++) {
      const size = 0.09 + chance(i + 40) * 0.1
      add(ball(size), i % 3 ? C.stone : 0xb8ae99, g, [(chance(i * 3) - 0.5) * 1.6, size * 0.6, (chance(i * 5) - 0.5) * 1.3], [i, i * 2, 0])
    }
    return g
  },
  cow() {
    const g = new Group()
    add(box(1.35, 0.68, 0.6), C.paper, g, [0, 0.95, 0])
    for (const [x, y, z, w, h] of [[-0.35, 1.1, 0.29, 0.45, 0.32], [0.25, 0.85, 0.29, 0.4, 0.3], [0.05, 1.12, -0.29, 0.5, 0.3]]) add(box(w, h, 0.05), C.bear, g, [x, y, z])
    add(box(0.5, 0.05, 0.4), C.bear, g, [-0.3, 1.3, 0])
    for (const x of [-0.52, 0.5]) for (const z of [-0.2, 0.2]) add(tube(0.08, 0.07, 0.62, 5), C.paper, g, [x, 0.31, z])
    add(ball(0.14), C.pink, g, [-0.35, 0.58, 0])
    link(g, C.paper, 0.03, [-0.68, 1.2, 0], [-0.8, 0.6, 0])
    add(ball(0.07), C.bear, g, [-0.8, 0.56, 0])
    const face = new Group()
    face.name = 'head'
    face.position.set(0.78, 1.25, 0)
    g.add(face)
    add(box(0.42, 0.34, 0.32), C.bear, face, [0.08, 0.05, 0])
    add(box(0.16, 0.24, 0.34), C.pink, face, [0.34, -0.02, 0])
    for (const z of [-0.14, 0.14]) {
      link(face, C.sand, 0.03, [-0.02, 0.2, z], [0.02, 0.4, z * 1.7])
      add(ball(0.08), C.bear, face, [-0.1, 0.12, z * 1.9])
      add(ball(0.035), C.ink, face, [0.2, 0.12, z * 1.15])
    }
    g.add(shadow(0.95, 0.5))
    return g
  },
  hedgehog() {
    const g = new Group()
    add(ball(0.22), C.dark, g, [0, 0.2, 0]).scale.set(1.25, 0.95, 1)
    for (let i = 0; i < 22; i++) {
      const round = i * 2.4
      const up = 0.15 + (i / 22) * 1.35
      const way = v(Math.cos(round) * Math.cos(up), Math.sin(up), Math.sin(round) * Math.cos(up))
      const spike = add(new ConeGeometry(0.035, 0.17, 4), i % 2 ? C.wood : C.sand, g, [way.x * 0.3, 0.2 + way.y * 0.24, way.z * 0.24])
      spike.quaternion.setFromUnitVectors(UP, way)
    }
    const face = new Group()
    face.name = 'head'
    g.add(face)
    add(new ConeGeometry(0.1, 0.24, 6).rotateZ(-Math.PI / 2), C.snout, face, [0.34, 0.15, 0])
    add(ball(0.035), C.ink, face, [0.46, 0.15, 0])
    for (const z of [-0.06, 0.06]) add(ball(0.022), C.ink, face, [0.33, 0.21, z])
    g.add(shadow(0.38, 0.3))
    return g
  },
  dog() {
    const g = new Group()
    const body = new Group()
    body.name = 'body'
    g.add(body)
    add(box(0.62, 0.27, 0.25), C.orange, body, [0, 0.44, 0])
    add(box(0.2, 0.2, 0.26), C.paper, body, [0.26, 0.4, 0])
    for (const x of [-0.24, 0.24]) for (const z of [-0.08, 0.08]) add(tube(0.045, 0.04, 0.32, 5), C.paper, body, [x, 0.16, z])
    add(box(0.26, 0.24, 0.24), C.orange, body, [0.42, 0.7, 0])
    add(box(0.16, 0.12, 0.14), C.paper, body, [0.6, 0.64, 0])
    add(ball(0.035), C.ink, body, [0.69, 0.69, 0])
    for (const z of [-0.12, 0.12]) {
      add(new ConeGeometry(0.07, 0.17, 4), C.wood, body, [0.36, 0.88, z])
      add(ball(0.025), C.ink, body, [0.55, 0.76, z * 0.6])
    }
    add(box(0.05, 0.05, 0.27), C.red, body, [0.33, 0.57, 0])
    const tail = new Group()
    tail.name = 'tail'
    tail.position.set(-0.3, 0.54, 0)
    body.add(tail)
    link(tail, C.orange, 0.04, [0, 0, 0], [-0.2, 0.26, 0])
    g.add(shadow(0.5, 0.26))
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
  for (const [i, [low, top]] of [[0.2, 0.23], [0.23, 0.22], [0.22, 0.17], [0.17, 0.07]].entries()) add(tube(top, low, 0.085, 10), i % 2 ? C.mustard : C.sun, hive, [0, 0.045 + i * 0.085, 0])
  add(ball(0.06), C.dark, hive, [0, 0.08, 0.2]).scale.z = 0.4
  add(ball(0.04), C.mustard, hive, [0, 0.36, 0])
  const honey = new Group()
  add(tube(0.17, 0.15, 0.2, 9), C.honey, honey, [0, 0.1, 0])
  add(tube(0.176, 0.166, 0.09, 9), C.paper, honey, [0, 0.1, 0])
  add(ball(0.045), C.sun, honey, [0, 0.1, 0.165]).scale.z = 0.4
  add(new ConeGeometry(0.21, 0.09, 9), C.red, honey, [0, 0.24, 0])
  add(tube(0.15, 0.15, 0.025, 9), C.paper, honey, [0, 0.205, 0])
  const cake = new Group()
  add(tube(0.24, 0.24, 0.02, 10), C.paper, cake, [0, 0.01, 0])
  add(tube(0.2, 0.2, 0.1, 10), C.pink, cake, [0, 0.07, 0])
  add(tube(0.205, 0.19, 0.03, 10), C.paper, cake, [0, 0.12, 0])
  add(tube(0.12, 0.12, 0.08, 9), C.pink, cake, [0, 0.17, 0])
  add(tube(0.125, 0.115, 0.025, 9), C.paper, cake, [0, 0.21, 0])
  for (let i = 0; i < 6; i++) add(ball(0.028), C.red, cake, [Math.cos(i * 1.05) * 0.16, 0.15, Math.sin(i * 1.05) * 0.16])
  add(tube(0.013, 0.013, 0.09, 4), C.teal, cake, [0, 0.265, 0])
  add(ball(0.025), C.sun, cake, [0, 0.325, 0])
  return [[hive, 0.37], [honey, 0.28], [cake, 0.34]]
}

const CONFETTI = 150
const ROLL_S = 1.1 // how soon the bear stops behind the gate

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
  private readonly scarf = new Group()
  private readonly flag: Mesh
  private readonly bees: Group[] = []
  private readonly wheels: Group[]
  private readonly limbs
  private readonly stack = load()
  private readonly things: Object3D[]
  private readonly sun: Mesh
  private readonly sails: Group
  private readonly crowd: Group[]
  private confetti: InstancedMesh | null = null
  private arrived: number | null = null
  private readonly light = new DirectionalLight(0xffffff, 0.55 * Math.PI)
  private fine = true // real shadows and a sharp picture, until the phone proves too slow
  private pace = 16
  private frames = 0
  private loose: Loose[] = []
  private before: Ride | null = null
  private last = 0
  private readonly eye = v(0, 0, 0)
  private readonly look = v(0, 0, 0)

  constructor(canvas: HTMLCanvasElement, private readonly road: Road) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' })
    this.renderer.outputColorSpace = LinearSRGBColorSpace
    const { scene, rig, tilt, bars, torso, head, hat } = this
    scene.background = new Color(C.sky)
    scene.fog = new Fog(C.sky, 45, 125)
    scene.add(new HemisphereLight(0xffffff, 0xd9a066, 0.72 * Math.PI))
    const { light } = this
    light.castShadow = this.renderer.shadowMap.enabled = true
    light.shadow.mapSize.set(1024, 1024)
    light.shadow.normalBias = 0.03
    Object.assign(light.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 50 })
    scene.add(light, light.target)
    land(scene, road)
    details(scene, road)
    this.sails = places(scene, road)
    this.crowd = crowd(scene, road)
    gate(scene, road)
    this.sun = new Mesh(new CircleGeometry(15, 28), new MeshBasicMaterial({ color: C.red, fog: false }))
    scene.add(this.sun)
    this.things = road.things.map(({ kind }) => DOLLS[kind]())
    scene.add(...this.things)

    scene.add(rig)
    rig.rotation.order = 'YXZ'
    rig.add(tilt, shadow(0.55, 1.15))
    const rim = new TorusGeometry(0.36, 0.055, 5, 16).rotateY(Math.PI / 2)
    const wheel = (parent: Object3D, z: number) => {
      const w = new Group()
      w.position.set(0, 0.41, z)
      add(rim, C.ink, w)
      for (let i = 0; i < 5; i++) add(box(0.018, 0.7, 0.018), C.paper, w, [0, 0, 0], [(i * Math.PI) / 5, 0, 0])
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
    for (const x of [-0.36, 0.36]) add(ball(0.095), C.bear, bars, [x, 1.21, 0.12])
    add(ball(0.08), C.sun, bars, [0, 1.12, -0.06])
    add(box(0.24, 0.08, 0.34), C.dark, tilt, [0, 1, 0.27])
    // Mudguards, the chain with its wheel, a lamp, and a flag to be seen by.
    const guard = (parent: Object3D, z: number) => add(new TorusGeometry(0.45, 0.035, 4, 10, 2.5).rotateY(Math.PI / 2), C.teal, parent, [0, 0.41, z], [0.35, 0, 0])
    guard(tilt, 0.65)
    guard(bars, -0.12)
    add(new TorusGeometry(0.11, 0.022, 4, 12).rotateY(Math.PI / 2), C.sun, tilt, [0.06, 0.4, 0.05])
    for (const y of [-0.1, 0.1]) link(tilt, C.ink, 0.013, [0.06, 0.4 + y, 0.05], [0.06, 0.41 + y * 0.45, 0.65])
    add(box(0.11, 0.09, 0.04), C.red, tilt, [0, 0.76, 1.1])
    add(tube(0.07, 0.05, 0.1, 7).rotateX(Math.PI / 2), C.paper, bars, [0, 1.02, -0.12])
    for (const x of [-0.44, 0.44]) add(tube(0.045, 0.045, 0.13, 6).rotateZ(Math.PI / 2), C.teal, bars, [x, 1.2, 0.12])
    link(tilt, C.paper, 0.012, [0.33, 0.85, 1.05], [0.33, 2.05, 1.18])
    const pennant = new BufferGeometry()
    pennant.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 0, 0.24, 0, 0, 0.12, 0.42], 3))
    pennant.computeVertexNormals()
    this.flag = new Mesh(pennant, new MeshBasicMaterial({ color: C.red, side: DoubleSide }))
    this.flag.position.set(0.33, 1.8, 1.16)
    tilt.add(this.flag)
    add(box(0.62, 0.05, 0.55), C.dark, tilt, [0, 0.86, 0.82])
    for (const side of [-1, 1]) {
      add(box(0.04, 0.16, 0.55), C.dark, tilt, [side * 0.31, 0.94, 0.82])
      link(tilt, C.ink, 0.025, [side * 0.2, 0.85, 0.9], [side * 0.05, 0.41, 0.67])
    }

    torso.position.set(0, 1.02, 0.2)
    tilt.add(torso)
    torso.scale.setScalar(1.1)
    // A broad brown back with a hump and a round tail: from behind that is what makes a bear.
    add(ball(0.41), C.bear, torso, [0, 0.32, -0.05]).scale.set(1, 1.08, 0.86)
    add(ball(0.31), C.bear, torso, [0, 0.56, -0.02]).scale.set(1.12, 0.8, 0.95)
    add(ball(0.1), C.dark, torso, [0, 0.12, 0.4])
    for (const [x, y] of [[-0.14, 0.5], [0.05, 0.58], [0.16, 0.46], [-0.03, 0.4]]) add(new ConeGeometry(0.05, 0.12, 4), C.dark, torso, [x, y, 0.29], [2.5, 0, 0])
    // Short trousers on braces, and a scarf.
    add(ball(0.4), C.teal, torso, [0, 0.1, -0.03]).scale.set(1.04, 0.62, 0.92)
    for (const side of [-1, 1]) {
      link(torso, C.sun, 0.026, [side * 0.21, 0.2, 0.3], [side * -0.13, 0.64, 0.25])
      add(ball(0.035), C.paper, torso, [side * 0.21, 0.22, 0.32])
    }
    add(new TorusGeometry(0.22, 0.07, 5, 10).rotateX(Math.PI / 2), C.red, torso, [0, 0.74, -0.08])
    this.scarf.position.set(0.12, 0.74, 0.14)
    torso.add(this.scarf)
    add(box(0.12, 0.03, 0.34), C.red, this.scarf, [0, 0, 0.17])
    add(box(0.12, 0.034, 0.05), C.paper, this.scarf, [0, 0, 0.29])
    head.position.set(0, 0.97, -0.14)
    torso.add(head)
    add(ball(0.3), C.bear, head).scale.set(1.05, 0.95, 1)
    for (const x of [-0.24, 0.24]) {
      add(ball(0.12), C.bear, head, [x, 0.22, 0]).scale.z = 0.6
      add(ball(0.075), C.snout, head, [x, 0.22, -0.05]).scale.z = 0.5
      add(ball(0.035), C.ink, head, [x * 0.5, 0.06, -0.27])
      add(ball(0.13), C.bear, head, [x * 0.8, -0.08, -0.06])
    }
    add(ball(0.15), C.snout, head, [0, -0.07, -0.25])
    add(ball(0.055), C.ink, head, [0, -0.02, -0.39])
    // A straw hat too small for him, between the ears.
    add(tube(0.2, 0.21, 0.025, 11), C.sun, hat)
    add(tube(0.11, 0.13, 0.12, 9), C.sun, hat, [0, 0.07, 0])
    add(tube(0.133, 0.137, 0.035, 9), C.red, hat, [0, 0.035, 0])
    for (const color of [C.ink, C.sun, C.ink]) {
      const bee = new Group()
      add(ball(0.03), color === C.ink ? C.sun : C.honey, bee).scale.z = 1.5
      add(box(0.09, 0.008, 0.035), C.paper, bee, [0, 0.03, 0])
      tilt.add(bee)
      this.bees.push(bee)
    }
    this.limbs = [-1, 1].map((side) => ({
      side,
      thigh: new Bar(tilt, C.teal, 0.13), shin: new Bar(tilt, C.bear, 0.095), foot: add(box(0.17, 0.1, 0.3), C.bear, tilt), crank: new Bar(tilt, C.ink, 0.025),
      upper: new Bar(tilt, C.bear, 0.115), lower: new Bar(tilt, C.bear, 0.095),
    }))
    for (const l of this.limbs) {
      add(box(0.18, 0.04, 0.2), C.sand, l.foot, [0, -0.07, 0])
      for (const x of [-0.05, 0, 0.05]) add(ball(0.025), C.ink, l.foot, [x, 0, -0.16])
    }
    this.dress()
  }

  resize(width: number, high: number): void {
    if (!width || !high) return
    this.renderer.setPixelRatio(Math.min(this.fine ? 2 : 1.25, devicePixelRatio || 1))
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
    this.light.dispose()
    this.renderer.dispose()
  }

  /** Puts the hat and the load back on. */
  private dress(): void {
    for (const { o } of this.loose) this.scene.remove(o)
    this.loose = []
    this.head.add(this.hat)
    this.hat.position.set(0.03, 0.28, 0)
    this.hat.rotation.set(0.1, 0, -0.18)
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
      this.hat.position.set(0.03, 0.28, 0)
      this.hat.rotation.set(0.1, 0, -0.18)
    }
    for (const i of s.hit) {
      const { kind } = this.road.things[i]
      // Nobody is hurt: the goose flies up, the dog leaps aside, the hedgehog rolls away.
      if (isAnimal(kind) && kind !== 'cow' && !before.hit.includes(i)) this.throwOff(this.things[i], (Math.sign(this.things[i].position.x - s.x) || 1) * 4, { goose: 6, dog: 4, hedgehog: 1.5 }[kind], s.v)
    }
  }

  private fly(dt: number): void {
    this.loose = this.loose.filter((l) => {
      const { o, speed } = l
      speed.y -= 12 * dt
      o.position.addScaledVector(speed, dt)
      o.rotation.z += l.spin * dt
      const ground = this.road.height(-o.position.z) + 0.08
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

  /** A phone that cannot keep up gets a plainer picture, for good: the ride itself matters more. */
  private watchPace(took: number): void {
    if (!this.fine || took > 250) return // a pause, not a slow frame
    this.pace += (took - this.pace) * 0.03
    if (++this.frames < 120 || this.pace < 25) return
    this.fine = this.light.castShadow = false
    this.scene.traverse((o) => {
      if (o.name === 'spot') o.visible = true
    })
    const { clientWidth, clientHeight } = this.renderer.domElement
    this.resize(clientWidth, clientHeight)
  }

  /** Behind the gate the bear rolls to a stop by itself; the ride is over and only the picture goes on. */
  private rollOut(s: Ride, passed: number): Ride {
    const left = Math.exp(-passed / ROLL_S)
    const way = s.v * ROLL_S * (1 - left)
    return { ...s, down: 0, d: s.d + way, x: s.x * left, dir: s.dir * left, bars: s.bars * left, w: s.w * left, sway: s.sway * left, push: 0, v: s.v * left, crank: s.crank + way * 0.85 }
  }

  private celebrate(s: Ride, now: number): void {
    this.crowd.forEach((group, i) => (group.position.y = Math.abs(Math.sin(now / 150 + i * 0.9)) * (0.12 + s.cargo * 0.1)))
    if (!s.cargo) return
    if (!this.confetti) {
      const paper = new MeshBasicMaterial({ side: DoubleSide })
      this.confetti = new InstancedMesh(box(0.1, 0.14, 0.01), paper, CONFETTI)
      this.confetti.frustumCulled = false
      for (let i = 0; i < CONFETTI; i++) this.confetti.setColorAt(i, new Color([C.red, C.teal, C.paper, C.pink, C.sun][i % 5]))
      this.scene.add(this.confetti)
    }
    const o = new Object3D()
    for (let i = 0; i < CONFETTI; i++) {
      const fall = (now / 1000) * (0.9 + chance(i) * 0.8) + chance(i * 3) * 6
      o.position.set(s.x + (chance(i * 5) - 0.5) * 10 + Math.sin(now / 500 + i) * 0.3, this.road.height(s.d) + 6 - (fall % 6), -s.d + 2.2 + (chance(i * 7) - 0.5) * 9)
      o.rotation.set(now / 300 + i, now / 400 + i * 2, 0)
      o.updateMatrix()
      this.confetti.setMatrixAt(i, o.matrix)
    }
    this.confetti.instanceMatrix.needsUpdate = true
  }

  draw(ride: Ride, now: number, calm: boolean): void {
    const { things, middle, height, surfaceAt } = this.road
    // A ride that was over before the page opened is shown at its end.
    this.arrived = ride.done ? (this.arrived ?? (this.before || calm ? now : now - 10_000)) : null
    const passed = this.arrived === null ? 0 : calm ? 10 : (now - this.arrived) / 1000
    const s = ride.done ? this.rollOut(ride, passed) : ride
    this.watchPace(now - this.last)
    const dt = Math.min(0.05, (now - this.last) / 1000)
    this.last = now
    this.follow(s)
    this.fly(dt)
    if (!calm) this.sails.rotation.z = now / 1600
    if (ride.done && !calm) this.celebrate(s, now)
    const { rig, tilt, bars, torso, head } = this
    const ground = height(s.d)
    // Down quickly, up again at the end of the rest.
    // The sun goes along: shadows are counted only near the bear.
    this.light.target.position.set(s.x, ground, -s.d - 7)
    this.light.position.set(s.x - 10, ground + 18, -s.d + 1)
    const lying = s.down > 0 ? Math.min(1, (FALL_S - s.down) / 0.35, s.down / 0.4) : 0
    const roll = lying ? s.side * 1.5 * lying : s.w + s.bars * s.v * 0.045
    rig.position.set(s.x, ground - (s.fell === 'river' ? 1.5 * lying : 0), -s.d)
    rig.rotation.set(Math.atan(height(s.d + 0.6) - height(s.d - 0.6)) / 1.2, -s.dir, 0)
    tilt.rotation.z = -roll
    tilt.position.y = lying * 0.28
    bars.rotation.y = -s.bars * 0.6
    // The road is felt.
    if (!calm && !lying) tilt.position.y += surfaceAt(s.d).shake * 0.006 * Math.min(1, s.v / 4) * Math.abs(Math.sin(s.d * 5))
    const flutter = calm ? 0 : Math.sin(now / 90) * Math.min(1, s.v / 5)
    this.scarf.rotation.set(-1.1 + Math.min(0.9, s.v * 0.16) + flutter * 0.18, flutter * 0.25, 0)
    this.flag.rotation.y = flutter * 0.4
    this.bees.forEach((bee, i) => {
      bee.visible = s.cargo > 0 && !lying
      const round = now / (260 + i * 70) + i * 2.1
      bee.position.set(Math.cos(round) * 0.42, 1.12 + Math.sin(now / 170 + i * 2) * 0.12, 0.85 + Math.sin(round) * 0.4)
      bee.rotation.y = -round
    })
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
      // Waves to the fair: with one paw, or with both if everything is whole.
      if (passed > 1 && (l.side > 0 || s.cargo === CARGO)) grip.lerp(v(l.side * (0.62 + (calm ? 0 : Math.sin(now / 130) * 0.1)), 2.16, -0.12), smooth((passed - 1) / 0.6))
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
      const { kind, d } = things[i]
      if (isAnimal(kind) && kind !== 'cow' && s.hit.includes(i)) {
        g.visible = this.loose.some(({ o }) => o === g)
        return
      }
      g.visible = d > s.d - 8 && d < s.d + 110
      if (!g.visible) return
      const x = thingX(s, i)
      const heard = s.heard[i]
      const moved = x - g.position.x
      g.position.set(x, height(d), -d)
      if (!isAnimal(kind)) return void (g.rotation.x = Math.atan(height(d + 0.5) - height(d - 0.5)))
      // Turned the way it walks; a still one looks at the road.
      const facing = Math.abs(moved) > 0.002 ? Math.sign(moved) : g.userData.facing ?? (x > middle(d) ? -1 : 1)
      g.userData.facing = facing
      g.rotation.set(0, facing > 0 ? 0 : Math.PI, 0)
      const walks = Math.abs(moved) > 0.002 && !calm
      if (kind === 'goose') g.rotation.z = walks ? Math.sin(now / 80) * 0.08 : 0
      // The cow lifts its head from the grass when it hears the bell.
      if (kind === 'cow') g.getObjectByName('head')!.position.y = heard ? 1.3 : 0.75 + (calm ? 0 : Math.sin(now / 400) * 0.05)
      if (kind === 'hedgehog') g.getObjectByName('head')!.visible = !heard
      if (kind === 'dog') {
        const out = heard && s.t - heard[0] < 5.5
        const body = g.getObjectByName('body')!
        body.scale.y = out ? 1 : 0.7
        body.position.y = out && !calm ? Math.abs(Math.sin(now / 110)) * 0.16 : 0
        body.getObjectByName('tail')!.rotation.x = calm ? 0 : Math.sin(now / (out ? 50 : 200)) * 0.6
      }
    })

    const tall = this.camera.aspect < 1
    const back = tall ? 5.1 : 4.6
    const dir = s.dir * 0.75
    const d = s.d - Math.cos(dir) * back
    const eye = v(s.x - Math.sin(dir) * back + 0.35, Math.max(height(d), ground) + 2.75, -d)
    const look = v(s.x + Math.sin(dir) * 6, ground + (tall ? 1.05 : 0.9), -s.d - Math.cos(dir) * 6)
    if (passed) {
      // Round to the front, to see his face.
      const turn = smooth((passed - 0.5) / 2.6)
      const round = turn * 2.75 // close by at the side, to stay inside the gate
      const far = back - turn * 0.5
      eye.lerp(v(s.x + Math.sin(round) * 2.6, ground + 2.75 - turn * 1.1, -s.d + Math.cos(round) * far), Math.min(1, turn * 3))
      look.lerp(v(s.x, ground + 1.35, -s.d), Math.min(1, turn * 4))
    }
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
