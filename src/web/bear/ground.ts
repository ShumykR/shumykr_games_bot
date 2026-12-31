/** The surface of the road: drawn from the very relief that the wheels feel, finely near the bear and coarsely far away. */
import { BufferGeometry, CircleGeometry, Color, Float32BufferAttribute, IcosahedronGeometry, InstancedMesh, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, type Scene } from 'three'
import { FRONT, knock, REAR, type Ride } from '../../bear/ride'
import { LENGTH, VERGE, type Ground, type Pit, type Road, type Stone } from '../../bear/road'

const LONG = 15 // metres in one piece
const [AHEAD, BEHIND] = [32, 10] // where the fine pieces are
const FINE: number[] = [-VERGE, -4.5, -4, -3.5, -3]
for (let i = 0; i <= 28; i++) FINE.push(-2.75 + (i * 5.5) / 28)
FINE.push(3, 3.5, 4, 4.5, VERGE)
const COARSE = [-VERGE, -3, -2.75, -2, -1.25, -0.5, 0.5, 1.25, 2, 2.75, 3, VERGE]

const [INK, PAPER, MUSTARD, GRASS] = [0x22211f, 0xfff3d3, 0xd9b13a, 0x93ad4c]
/** The colour of one patch of the road. `lot` is its own number from 0 to 1, `sunk` how deep a wheel sinks there. */
const LOOKS: Record<Ground, (off: number, lot: number, sunk: number) => number> = {
  asphalt: (off, lot) => (off > 3 ? MUSTARD : off > 2.75 ? INK : lot > 0.93 ? 0x8d8678 : 0x9b9484),
  dirt: (off, lot) => (off > 3 ? MUSTARD : off > 2.75 ? 0xa9773f : lot > 0.85 ? 0xc3915a : 0xcf9d60),
  cobbles: (off) => (off > 3 ? MUSTARD : off > 2.75 ? INK : 0x857a68), // the joints; the stones are laid on top
  mud: (off, lot, sunk) => (off > 4.4 ? GRASS : sunk > 0.85 ? (lot > 0.88 ? 0x5e5a38 : lot > 0.45 ? 0x57412a : 0x634b30) : sunk > 0.5 ? 0x7a5f3a : lot > 0.7 ? 0xb8a75c : 0xc9b86c),
  gravel: (off, lot) => (off > 3 ? MUSTARD : off > 2.75 ? 0xb3a582 : lot > 0.8 ? 0xc9bc9a : lot > 0.4 ? 0xd0c4a5 : 0xd6caad),
  planks: () => 0x5d8f86, // the bed of the river; the bridge is laid over it
}
const EARTH: Record<Ground, number> = { asphalt: 0x8a6238, dirt: 0x8f6334, cobbles: 0x7b5f3e, mud: 0x5a4329, gravel: 0x94764a, planks: 0x5d8f86 }
const lotOf = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5
  return s - Math.floor(s)
}

type Height = (off: number, d: number) => number

export class RoadSurface {
  private readonly coarse: Mesh[] = []
  private readonly fine = new Map<number, Mesh>()
  private readonly material = new MeshLambertMaterial({ vertexColors: true, flatShading: true })
  private readonly stones: InstancedMesh
  private readonly flying = new Map<number, { x: number; y: number; z: number; vx: number; vy: number; vz: number }>()
  private readonly gone = new Set<number>()
  private readonly spray: InstancedMesh
  private readonly drops = Array.from({ length: 48 }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, left: 0 }))
  private nextDrop = 0
  private readonly o = new Object3D()

  /** `lie`: how high the land beside the road is over the road. */
  constructor(private readonly scene: Scene, private readonly road: Road, private readonly lie: Height) {
    const { pits, stones, middle, height, relief } = road
    for (let n = 0; n * LONG < LENGTH + 160; n++) {
      const mesh = this.piece(n, COARSE, 1.25, false)
      this.coarse.push(mesh)
      scene.add(mesh)
    }
    for (const p of pits) {
      if (p.kind === 'hump') continue
      scene.add(this.hollow(p))
      if (p.kind === 'hole') continue
      const level = height(p.d) + relief(p.off, p.d, false) + p.deep * 0.65
      for (const [size, color, up] of [[0.84, 0x4d9a96, 0], [0.5, 0x86cbc6, 0.006]]) {
        const water = new Mesh(new CircleGeometry(size, 11).rotateX(-Math.PI / 2).scale(p.wide, 1, p.long), new MeshBasicMaterial({ color }))
        water.position.set(middle(p.d) + p.off - up * 20 * p.wide, level + up, -p.d)
        water.rotation.x = Math.atan(height(p.d + 0.5) - height(p.d - 0.5))
        scene.add(water)
      }
    }
    this.stones = new InstancedMesh(new IcosahedronGeometry(1, 0), new MeshLambertMaterial({ flatShading: true }), stones.length)
    stones.forEach((s, i) => {
      this.stones.setColorAt(i, new Color([0x9a917f, 0xb8ae99, 0x857c6b][i % 3]))
      this.place(i, middle(s.d) + s.off, height(s.d) + relief(s.off, s.d, false) + s.r * (s.loose ? 0.45 : 0.25), -s.d)
    })
    this.stones.castShadow = this.stones.receiveShadow = true
    this.stones.frustumCulled = false
    this.spray = new InstancedMesh(new IcosahedronGeometry(1, 0), new MeshBasicMaterial(), this.drops.length)
    this.spray.frustumCulled = false
    this.drops.forEach((_, i) => this.spray.setColorAt(i, new Color(PAPER)))
    scene.add(this.stones, this.spray)
    this.fly(0)
  }

  /** The earth laid bare in a pit: round, darker towards the bottom, with a broken edge. */
  private hollow(p: Pit): Mesh {
    const { middle, height, relief, surfaceAt } = this.road
    const { kind } = surfaceAt(p.d)
    const [RINGS, SIDES] = [6, 16]
    const point = (ring: number, side: number) => {
      const round = ((side % SIDES) / SIDES) * 2 * Math.PI
      const far = (ring / RINGS) * (ring === RINGS ? 0.92 + lotOf(p.d + (side % SIDES) * 3) * 0.2 : 1)
      const [off, d] = [p.off + Math.cos(round) * far * p.wide, p.d + Math.sin(round) * far * p.long]
      return [middle(d) + off, height(d) + relief(off, d, false) + 0.022, -d]
    }
    const position: number[] = []
    const color: number[] = []
    for (let ring = 0; ring < RINGS; ring++)
      for (let side = 0; side < SIDES; side++) {
        const tint = new Color(EARTH[kind]).multiplyScalar([0.42, 0.48, 0.6, 0.75, 0.95, 1.18][ring] * (0.94 + lotOf(ring * 31 + side + p.d) * 0.12))
        const [a, b, c, e] = [point(ring, side), point(ring + 1, side), point(ring + 1, side + 1), point(ring, side + 1)]
        position.push(...a, ...b, ...c, ...a, ...c, ...e)
        for (let k = 0; k < 6; k++) color.push(tint.r, tint.g, tint.b)
      }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(position, 3))
    geometry.setAttribute('color', new Float32BufferAttribute(color, 3))
    geometry.computeVertexNormals()
    const mesh = new Mesh(geometry, this.material)
    mesh.receiveShadow = true
    return mesh
  }

  private place(i: number, x: number, y: number, z: number, turn = 0): void {
    const { r, loose } = this.road.stones[i]
    this.o.position.set(x, y, z)
    this.o.rotation.set(i + turn, i * 2, turn)
    this.o.scale.set(r * 1.15, r * (loose ? 0.85 : 1), r)
    this.o.updateMatrix()
    this.stones.setMatrixAt(i, this.o.matrix)
  }

  private piece(n: number, across: readonly number[], step: number, fine: boolean): Mesh {
    const { middle, height, relief, sinkAt, surfaceAt, pits } = this.road
    const from = n * LONG - 30
    const rows = Math.round(LONG / step)
    const near = pits.filter((p) => p.d + p.long > from - 1 && p.d - p.long < from + LONG + 1)
    const rises: number[] = [] // the relief alone, for the colour
    const points: number[] = []
    for (let r = 0; r <= rows; r++) {
      const d = from + r * step
      const [mid, high, bridge] = [middle(d), height(d), surfaceAt(d).kind === 'planks']
      for (const off of across) {
        const rise = bridge ? 0 : relief(off, d, false)
        rises.push(rise)
        points.push(mid + off, high + rise + this.lie(off, d), -d)
      }
    }
    const position: number[] = []
    const color: number[] = []
    const tint = new Color()
    const wide = across.length
    for (let r = 0; r < rows; r++) {
      const d = from + (r + 0.5) * step
      const { kind } = surfaceAt(d)
      for (let i = 0; i < wide - 1; i++) {
        const [a, b] = [r * wide + i, (r + 1) * wide + i]
        const off = (across[i] + across[i + 1]) / 2
        const rise = (rises[a] + rises[a + 1] + rises[b] + rises[b + 1]) / 4
        const lot = lotOf((from + 40) * 7 + r * 61 + i)
        let paint = LOOKS[kind](Math.abs(off), lot, sinkAt(off, d))
        for (const p of near) {
          if (p.kind === 'hump' && Math.abs(d - p.d) < p.long && Math.abs(off) < 2.75) paint = Math.floor((off + 10) / 0.6) % 2 ? PAPER : INK
        }
        // What is low is dark, as if wet, and what is high is worn light.
        tint.set(paint).multiplyScalar(kind === 'planks' ? 1 : Math.max(0.55, Math.min(1.1, 1 + rise * (kind === 'gravel' ? 4 : fine ? 2.6 : 1.6))) * (0.97 + lot * 0.06))
        for (const k of [a, a + 1, b + 1, a, b + 1, b]) {
          position.push(points[k * 3], points[k * 3 + 1], points[k * 3 + 2])
          color.push(tint.r, tint.g, tint.b)
        }
      }
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(position, 3))
    geometry.setAttribute('color', new Float32BufferAttribute(color, 3))
    geometry.computeVertexNormals()
    const mesh = new Mesh(geometry, this.material)
    mesh.receiveShadow = true
    return mesh
  }

  /** Fine pieces come and go with the bear, one in a frame, but at once where it is. */
  private follow(d: number): void {
    let built = 0
    this.coarse.forEach((coarse, n) => {
      const from = n * LONG - 30
      const wanted = from < d + AHEAD && from + LONG > d - BEHIND
      let fine = this.fine.get(n)
      if (wanted && !fine && (from < d + 8 || !built++)) {
        fine = this.piece(n, FINE, 0.2, true)
        this.fine.set(n, fine)
        this.scene.add(fine)
      } else if (!wanted && fine) {
        this.scene.remove(fine)
        fine.geometry.dispose()
        this.fine.delete(n)
        fine = undefined
      }
      coarse.visible = !fine
    })
  }

  draw(s: Ride, dt: number, calm: boolean): void {
    this.follow(s.d)
    const { stones, middle, height } = this.road
    const wheels = [FRONT, -REAR].map((at) => [s.x + Math.sin(s.dir) * at, s.d + Math.cos(s.dir) * at])
    // A loose stone jumps from under the wheel.
    if (s.v > 0.5 && s.down <= 0)
      stones.forEach((t: Stone, i) => {
        if (!t.loose || Math.abs(t.d - s.d) > 1.2 || this.gone.has(i)) return
        const x = middle(t.d) + t.off
        if (!wheels.some(([wx, wd]) => Math.hypot(wx - x, wd - t.d) < t.r + 0.1)) return
        const side = Math.sign(x - wheels[0][0]) || 1
        this.gone.add(i)
        this.flying.set(i, { x, y: height(t.d) + t.r, z: -t.d, vx: side * (1 + lotOf(i) * 1.5), vy: 1 + lotOf(i * 3) * 1.6, vz: -s.v * 0.7 })
      })
    if (this.flying.size) {
      for (const [i, f] of this.flying) {
        f.vy -= 9 * dt
        f.x += f.vx * dt
        f.y += f.vy * dt
        f.z += f.vz * dt
        const low = height(-f.z) + stones[i].r * 0.5
        if (f.y < low) {
          f.y = low
          f.vy *= -0.3
          f.vx *= 0.6
          f.vz *= 0.6
          if (Math.abs(f.vz) < 0.2) this.flying.delete(i)
        }
        this.place(i, f.x, f.y, f.z, (f.x + f.z) * 6)
      }
      this.stones.instanceMatrix.needsUpdate = true
    }
    if (!calm && s.v > 1) {
      const { kind } = this.road.surfaceAt(s.d)
      const splash = s.wet > 0.5
      const sunk = this.road.sinkAt(s.x - middle(s.d), s.d)
      if (splash || (kind !== 'planks' && kind !== 'asphalt' && (sunk > 0.6 || knock(s) > 1.3))) for (let i = 0; i < (splash ? 3 : 1); i++) this.throwDrop(wheels[splash || i % 2 ? 0 : 1], s, splash ? 0x86cbc6 : LOOKS[kind](0, 0, sunk))
    }
    this.fly(dt)
  }

  private throwDrop([x, d]: number[], s: Ride, color: number): void {
    const i = this.nextDrop++ % this.drops.length
    const lot = lotOf(this.nextDrop)
    Object.assign(this.drops[i], { x, y: this.road.height(d) + 0.05, z: -d, vx: (lot - 0.5) * 3.4, vy: 1.2 + lotOf(this.nextDrop * 3) * 1.8, vz: -s.v * 0.6, left: 0.6 })
    this.spray.setColorAt(i, new Color(color))
    this.spray.instanceColor!.needsUpdate = true
  }

  private fly(dt: number): void {
    this.drops.forEach((p, i) => {
      p.left -= dt
      p.vy -= 8 * dt
      this.o.position.set((p.x += p.vx * dt), (p.y += p.vy * dt), (p.z += p.vz * dt))
      this.o.rotation.set(0, 0, 0)
      this.o.scale.setScalar(p.left > 0 ? 0.05 * Math.min(1, p.left * 3) : 0)
      this.o.updateMatrix()
      this.spray.setMatrixAt(i, this.o.matrix)
    })
    this.spray.instanceMatrix.needsUpdate = true
  }
}
