/** The kitchen as its cook sees it: the stove, the board, the shelf; and the plate at the end. It draws a `Kitchen` and finds by itself what has changed. */
import {
  CanvasTexture, CircleGeometry, Color, ConeGeometry, DirectionalLight, Group, HemisphereLight, LinearSRGBColorSpace, Mesh, MeshBasicMaterial, MeshLambertMaterial, PerspectiveCamera, Plane, PlaneGeometry,
  Raycaster, Scene, Sprite, SpriteMaterial, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget, type BufferGeometry, type Object3D,
} from 'three'
import { FOODS, OLD_FOODS, POTS, type Food, type Pot } from '../../kitchen/food'
import { BOIL_S, browned, flares, FOAM_S, isBurnt, isReady, isWet, type Item, type Kitchen, type Spice, type Vessel } from '../../kitchen/stove'
import { ball, box, food, lathe, LOOSE, lots, paint, ring, rod, solid, type State } from './models'
import { T } from './text'

const BACK = -2.25
const X: Record<Pot, number> = { pot: -1.22, pan: 1.28 }
const BOARD = new Vector3(-1.3, 0.12, 0.3)
export type Tool = Spice | 'taste'
const TOOLS: Record<Tool, number> = { water: 0.3, salt: 0.98, sugar: 1.6, taste: 2.2 }
const PLACE = Object.fromEntries(FOODS.map((f, i) => [f, new Vector3((-2 + (i % 5)) * [0.95, 0.9, 0.84][Math.floor(i / 5)], 0, 1.5 + Math.floor(i / 5) * 0.97)])) as Record<Food, Vector3>
/** The table with the plate stands far away. */
const FAR = 40

export type Target = { k: 'food'; food: Food } | { k: 'board' } | { k: 'knob'; to: Pot } | { k: 'tool'; tool: Tool } | { k: 'pot'; to: Pot } | null
export type Load = { k: 'food'; food: Food; cut: number; fill?: Food } | { k: 'tool'; tool: Tool } | { k: 'pot'; to: Pot }

interface Bit { mesh: Mesh; from: Vector3; to: Vector3; at: number; look: string; bob: number }
interface Puff { s: Sprite; age: number; life: number; x: number; z: number; size: number; high: number }
interface Hob { group: Group; knob: Object3D; flames: Mesh[]; liquid: Mesh; was: { water: number; salt: number; sugar: number } }

export class KitchenScene {
  private readonly renderer: WebGLRenderer
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(41, 1, 0.1, 80)
  private readonly sun = new DirectionalLight('#fff0d2', 1.75)
  private readonly hobs: Record<Pot, Hob>
  private readonly tools: Record<Tool, Group>
  private readonly knife = new Group()
  private readonly bits = new Map<Item, Bit>()
  private readonly puffs: Puff[] = []
  private readonly plate = new Group()
  /** What an old menu does not have. */
  private readonly extra = new Group()
  private readonly blaze: Mesh[]
  private readonly foam: Mesh
  private readonly cover: Mesh
  private flared = false
  private boiled = 0
  private covered = -9
  private readonly lid: Mesh
  private readonly soup: Mesh
  private readonly served = new Group()
  private kitchen: Kitchen | null = null
  private carried: { load: Load; mesh: Object3D | null; at: Vector3 } | null = null
  private dropped: Vector3 | null = null
  private pours: { tool: Tool; to: Pot; at: number }[] = []
  private cut = 0
  private now = 0
  private chop = 0
  private look: 'kitchen' | 'plate' = 'kitchen'
  private open = 0
  private frames = 0
  private slow = 0

  constructor(private readonly target: HTMLCanvasElement, private readonly calm: boolean) {
    this.renderer = new WebGLRenderer({ canvas: target, antialias: true })
    this.renderer.outputColorSpace = LinearSRGBColorSpace
    this.renderer.shadowMap.enabled = true
    const { scene, sun } = this
    scene.background = new Color('#e9b39f')
    scene.add(new HemisphereLight('#fff6ec', '#c08a78', 2.1), sun, sun.target)
    sun.position.set(-5, 9, 4)
    sun.castShadow = true
    sun.shadow.mapSize.set(1024, 1024)
    Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 7, bottom: -6 })
    sun.shadow.bias = -0.002
    sun.shadow.normalBias = 0.03
    this.room()
    this.hobs = { pot: this.hob('pot'), pan: this.hob('pan') }
    this.tools = {
      water: this.tool('water', solid([[lathe([[0, 0], [0.28, 0], [0.34, 0.35], [0.24, 0.62], [0.29, 0.74], [0.25, 0.74], [0.2, 0.62], [0, 0.6]]), '#eaf4f5'], [ring(0.17, 0.04, 16), '#eaf4f5', -0.29, 0.4], [rod(0.21, 0.02), '#7fb4c4', 0, 0.62]])),
      salt: this.tool('salt', solid([[lathe([[0, 0], [0.24, 0], [0.19, 0.42], [0, 0.42]]), '#fff6e6'], [ball(0.2, 1, 0.75), '#8c97a6', 0, 0.43]])),
      sugar: this.tool('sugar', solid([[lathe([[0, 0], [0.27, 0], [0.33, 0.4], [0.28, 0.4], [0, 0.36]]), '#f0b1bb'], [ball(0.28, 1, 0.45), '#fffcf6', 0, 0.38]])),
      taste: this.tool('taste', solid([[box(0.07, 0.07, 0.78), '#a5683a', 0, 0.06, 0.01], [ball(0.17, 1, 0.3, 1.3), '#c08550', 0, 0.08, -0.48]])),
    }
    this.add(solid([[box(1.9, 0.12, 1.25), '#eac28e', BOARD.x, 0.06, BOARD.z], [rod(0.09, 0.02, 16), '#99583a', BOARD.x - 0.78, 0.125, BOARD.z]]))
    const blade = new Mesh(solid([[box(0.03, 0.2, 0.72), '#eef3f4', 0, 0.06, -0.3], [box(0.09, 0.12, 0.42), '#4a2a20', 0, 0.09, 0.27]]), paint())
    blade.castShadow = true
    this.knife.add(blade)
    this.knife.position.set(-0.54, 0.18, 0.25)
    this.knife.rotation.y = 0.25
    scene.add(this.knife)
    for (const [i, f] of FOODS.entries()) {
      const { x, z } = PLACE[f]
      const to = OLD_FOODS.includes(f) ? this.scene : this.extra
      this.add(solid([[lathe([[0, 0], [0.3, 0], [0.41, 0.07], [0.39, 0.09], [0.29, 0.05], [0, 0.05]]), '#fbeada', x, 0, z]]), to)
      const mesh = this.add(food(f), to)
      mesh.position.set(x, 0.05, z)
      mesh.scale.setScalar(0.8)
      this.tag(T.food[f], x, z + 0.47, i < 10 ? 0.82 : 0.78, to)
    }
    scene.add(this.extra)
    this.blaze = Array.from({ length: 16 }, (_, i) => {
      const f = new Mesh(new ConeGeometry(0.2, 1, 7), new MeshBasicMaterial({ color: ['#f58f35', '#ffd969', '#e5532a'][i % 3] }))
      const wide = 0.75 * Math.sqrt(i / 16)
      f.position.set(X.pan + Math.cos(i * 2.4) * wide, 1.1, BACK + Math.sin(i * 2.4) * wide)
      scene.add(f)
      return f
    })
    this.foam = this.add(solid(Array.from({ length: 22 }, (_, i): Parameters<typeof solid>[0][number] => [ball(0.2 + (i % 3) * 0.05), '#fffdf6', Math.cos(i * 2.4) * 0.8 * Math.sqrt(i / 21), 0, Math.sin(i * 2.4) * 0.8 * Math.sqrt(i / 21)])))
    this.cover = this.add(solid([[lathe([[1.06, 0], [1.0, 0.16], [0.6, 0.3], [0, 0.34]], 36), '#c7d0d4'], [ring(1.05, 0.04, 36), '#8c97a6', 0, 0, 0, Math.PI / 2], [ball(0.14), '#8b5130', 0, 0.44]]))
    // The plate for the guest, under a silver lid.
    this.plate.position.set(FAR, 0, 0)
    scene.add(this.plate)
    this.add(solid([[rod(7, 0.3, 40), '#a9603c', 0, -0.15], [rod(2.3, 0.03, 40), '#fbeedc', 0, 0.02], [ring(2.1, 0.03, 40), '#c93f36', 0, 0.035, 0, Math.PI / 2], [lathe([[0, 0], [0.9, 0], [1.5, 0.3], [1.55, 0.36], [1.42, 0.34], [0.86, 0.1], [0, 0.1]], 40), '#fffaf0', 0, 0.04], [ring(1.49, 0.03, 40), '#27457f', 0, 0.4, 0, Math.PI / 2]], 2), this.plate)
    this.soup = new Mesh(new CircleGeometry(1.25, 36), new MeshLambertMaterial({ color: '#c98a3a' }))
    this.soup.rotation.x = -Math.PI / 2
    this.soup.position.y = 0.27
    this.plate.add(this.soup, this.served)
    this.lid = this.add(solid([[lathe([[1.5, 0], [1.42, 0.55], [1.05, 1.05], [0.5, 1.3], [0, 1.35]], 40), '#dfe4e6'], [ring(1.5, 0.05, 40), '#b9c2c7', 0, 0, 0, Math.PI / 2], [ball(0.16), '#c9a24a', 0, 1.47]]), this.plate)
    const cloud = this.cloud()
    for (let i = 0; i < 44; i++) {
      const s = new Sprite(new SpriteMaterial({ map: cloud, transparent: true, depthWrite: false }))
      s.visible = false
      scene.add(s)
      this.puffs.push({ s, age: 9, life: 1, x: 0, z: 0, size: 1, high: 0.6 })
    }
  }

  private add(geometry: BufferGeometry, to: Object3D = this.scene): Mesh {
    const m = new Mesh(geometry, paint())
    m.castShadow = m.receiveShadow = true
    to.add(m)
    return m
  }
  private room(): void {
    this.add(solid([[box(14, 0.4, 12), '#bd7049', 0, -0.2, 1]], 2))
    const tiles: Parameters<typeof solid>[0][number][] = []
    for (let i = -4; i <= 4; i++)
      for (let j = 0; j < 6; j++) {
        tiles.push([box(0.96, 0.96, 0.12), (i + j) % 2 ? '#fbdfcd' : '#f5cbb8', i, 0.55 + j, -4.1])
        if ((i * 3 + j + 30) % 4 === 0) for (const a of [0, Math.PI / 2]) tiles.push([ball(0.24, 0.42, 1, 0.12), '#3a5a99', i, 0.55 + j, -4.03, 0, 0, a + Math.PI / 4])
      }
    this.add(solid(tiles, 0.6))
    const shelf: typeof tiles = [[box(4.6, 0.09, 0.4), '#9b583a', 0, 3.15, -3.85]]
    for (const [x, c] of [[-1.9, '#3a5a99'], [-1.35, '#6f8f4b'], [1.2, '#d3473d'], [1.8, '#3a5a99']] as const) shelf.push([lathe([[0, 0], [0.2, 0], [0.23, 0.35], [0.14, 0.48], [0.14, 0.55], [0, 0.55]]), c, x, 3.2, -3.85], [ball(0.16, 1, 0.4), '#f6e3bd', x, 3.77, -3.85])
    for (const [x, a] of [[-0.35, 0.2], [0.1, -0.1], [0.5, 0.15]] as const) shelf.push([box(0.05, 1.05, 0.05), '#8b5130', x, 2.35, -3.85, 0, 0, a], [ball(0.17, 1, 1.25, 0.35), '#c98a4a', x + Math.sin(a) * 0.6, 1.72, -3.83])
    this.add(solid(shelf))
    this.add(solid([[box(5.3, 0.34, 2.75), '#fff5e4', 0, 0.17, -2.35], [box(5.3, 0.62, 0.12), '#ecdac2', 0, 0.12, -0.93]]))
  }
  private hob(id: Pot): Hob {
    const x = X[id]
    this.add(solid([[lathe([[0, 0], [1.05, 0], [1.02, 0.1], [0, 0.1]], 32), '#4b3a42', x, 0.33, BACK], ...Array.from({ length: 6 }, (_, i): Parameters<typeof solid>[0][number] => [box(0.95, 0.07, 0.09), '#33262d', x + Math.cos(i * 1.047) * 0.55, 0.5, BACK + Math.sin(i * 1.047) * 0.55, 0, -i * 1.047])]))
    const flames = Array.from({ length: 14 }, (_, i) => {
      const f = new Mesh(new ConeGeometry(0.09, 0.34, 7), new MeshBasicMaterial({ color: i % 3 ? '#f58f35' : '#ffd969' }))
      f.position.set(x + Math.cos(i * 0.449) * 0.8, 0.56, BACK + Math.sin(i * 0.449) * 0.8)
      this.scene.add(f)
      return f
    })
    const knob = this.add(solid([[rod(0.19, 0.14, 24, 0.175), '#d23c33', 0, 0, 0, Math.PI / 2], [box(0.075, 0.32, 0.07), '#fff8ec', 0, 0, 0.09]]))
    knob.position.set(x, 0.215, -0.8)
    const group = new Group()
    this.scene.add(group)
    if (id === 'pot')
      this.add(solid([
        [lathe([[0, 0], [0.88, 0], [0.98, 0.1], [1.0, 1.0], [1.06, 1.03], [1.06, 1.08], [0.96, 1.08], [0.92, 0.12], [0, 0.1]], 40), '#335a9c'], [ring(1.02, 0.035, 40), '#fff6e6', 0, 1.07, 0, Math.PI / 2],
        [ring(0.2, 0.065, 18), '#27457f', 1.12, 0.74, 0, Math.PI / 2], [ring(0.2, 0.065, 18), '#27457f', -1.12, 0.74, 0, Math.PI / 2], [ball(0.3, 1, 0.6, 0.12), '#fff6e6', 0, 0.52, 0.985],
      ], 1.5), group)
    else this.add(solid([[lathe([[0, 0], [0.88, 0], [1.05, 0.34], [1.0, 0.36], [0.84, 0.07], [0, 0.06]], 40), '#5d4a50'], [box(0.17, 0.11, 1.15), '#8b5130', 0.72, 0.42, 1.12, 0.12, 0.55]]), group)
    const liquid = new Mesh(new CircleGeometry(id === 'pot' ? 0.94 : 0.9, 36), new MeshLambertMaterial({ color: '#9ccad4', transparent: true, opacity: 0.86 }))
    liquid.rotation.x = -Math.PI / 2
    liquid.receiveShadow = true
    group.add(liquid)
    return { group, knob, flames, liquid, was: { water: 0, salt: 0, sugar: 0 } }
  }
  private tool(id: Tool, geometry: BufferGeometry): Group {
    const g = new Group()
    this.add(geometry, g)
    g.position.set(TOOLS[id], 0, 0.3)
    this.scene.add(g)
    this.tag(T.tool[id], TOOLS[id], 0.9, 0.56)
    return g
  }
  /** A slip of paper on the table with the name of what stands behind it. */
  private tag(word: string, x: number, z: number, wide: number, to: Object3D = this.scene): void {
    const c = document.createElement('canvas')
    c.height = 84
    c.width = Math.round((c.height * wide) / 0.23)
    const map = new CanvasTexture(c)
    const write = () => {
      const q = c.getContext('2d')!
      q.fillStyle = '#fbf0de'
      q.beginPath()
      q.roundRect(0, 0, c.width, c.height, 16)
      q.fill()
      q.font = "700 68px 'Alegreya Sans', sans-serif"
      q.fillStyle = '#4a2338'
      q.textAlign = 'center'
      q.fillText(word, c.width / 2, 62, c.width - 12)
      map.needsUpdate = true
    }
    write()
    // The canvas does not wait for its font by itself.
    void document.fonts?.load("700 68px 'Alegreya Sans'", word).then(write, () => {})
    const m = new Mesh(new PlaneGeometry(wide, 0.23), new MeshBasicMaterial({ map, transparent: true }))
    m.position.set(x, 0.06, z)
    m.rotation.x = -Math.PI / 2 + 0.25
    to.add(m)
  }
  /** The shelf of the full menu, or of the old one. */
  stock(full: boolean): void {
    this.extra.visible = full
  }
  private cloud(): CanvasTexture {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const q = c.getContext('2d')!
    const r = lots(9)
    q.fillStyle = '#fff'
    for (let i = 0; i < 14; i++) {
      q.globalAlpha = 0.34
      q.beginPath()
      q.arc(64 + (r() - 0.5) * 46, 64 + (r() - 0.5) * 46, 14 + r() * 18, 0, 7)
      q.fill()
    }
    return new CanvasTexture(c)
  }

  resize(w: number, h: number): void {
    if (!w || !h) return
    this.renderer.setPixelRatio(Math.min(this.slow ? 1.25 : 2, devicePixelRatio || 1))
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.aim()
  }
  /** The whole table must be seen, however narrow the screen is. */
  private aim(): void {
    const { camera } = this
    if (this.look === 'kitchen') {
      camera.fov = (2 * Math.atan(0.425 * Math.max(1, 0.5625 / camera.aspect)) * 180) / Math.PI
      camera.position.set(0, 8.9, 7.2)
      camera.lookAt(0, 0.25, -0.62)
    } else {
      camera.fov = (2 * Math.atan(0.45 * Math.max(1, 0.5625 / camera.aspect)) * 180) / Math.PI
      const a = this.calm ? 0.3 : Math.sin(this.now * 0.35) * 0.7
      camera.position.set(FAR + Math.sin(a) * 6.4, 4.7, Math.cos(a) * 6.4)
      // Below the plate lies the card.
      camera.lookAt(FAR, -1.7, 0)
    }
    camera.updateProjectionMatrix()
  }

  /** A small picture of a thing from the shelf, for cards and notes. */
  picture(what: Food): string {
    const n = 112
    const scene = new Scene()
    scene.add(new HemisphereLight('#fff6ec', '#c08a78', 2.4))
    const sun = new DirectionalLight('#fff0d2', 1.6)
    sun.position.set(-3, 6, 3)
    const mesh = new Mesh(food(what), paint())
    mesh.position.y = -0.27
    scene.add(sun, mesh)
    const camera = new PerspectiveCamera(24, 1, 0.1, 20)
    camera.position.set(0, 2.1, 2.1)
    camera.lookAt(0, 0, 0)
    const target = new WebGLRenderTarget(n, n, { samples: 4 })
    this.renderer.setRenderTarget(target)
    this.renderer.setClearColor(0, 0)
    this.renderer.clear()
    this.renderer.render(scene, camera)
    const data = new Uint8Array(n * n * 4)
    this.renderer.readRenderTargetPixels(target, 0, 0, n, n, data)
    this.renderer.setRenderTarget(null)
    target.dispose()
    const c = document.createElement('canvas')
    c.width = c.height = n
    const q = c.getContext('2d')!
    const image = q.createImageData(n, n)
    // The rows come from below.
    for (let y = 0; y < n; y++) image.data.set(data.subarray((n - 1 - y) * n * 4, (n - y) * n * 4), y * n * 4)
    q.putImageData(image, 0, 0)
    return c.toDataURL()
  }

  private ray(x: number, y: number, high: number): Vector3 {
    const b = this.target.getBoundingClientRect()
    const ray = new Raycaster()
    ray.setFromCamera(new Vector2(((x - b.left) / b.width) * 2 - 1, 1 - ((y - b.top) / b.height) * 2), this.camera)
    return ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -high), new Vector3()) ?? new Vector3(99, 0, 99)
  }
  /** What is under the finger. */
  at(x: number, y: number): Target {
    const p = this.ray(x, y, 0.2)
    const near = (cx: number, cz: number, r: number) => Math.hypot(p.x - cx, p.z - cz) < r
    for (const to of POTS) if (near(X[to], -0.72, 0.5)) return { k: 'knob', to }
    for (const [tool, tx] of Object.entries(TOOLS) as [Tool, number][]) if (Math.abs(p.x - tx) < 0.33 && Math.abs(p.z - 0.15) < 0.68) return { k: 'tool', tool }
    if (this.onBoard(x, y)) return { k: 'board' }
    const f = FOODS.find((f) => Math.abs(p.x - PLACE[f].x) < 0.475 && p.z > PLACE[f].z - 0.4 && p.z <= PLACE[f].z + 0.57 && (this.extra.visible || OLD_FOODS.includes(f)))
    if (f) return { k: 'food', food: f }
    const to = this.over(x, y)
    return to && { k: 'pot', to }
  }
  onBoard(x: number, y: number): boolean {
    const p = this.ray(x, y, 0.15)
    return Math.abs(p.x - BOARD.x) < 1.05 && Math.abs(p.z - BOARD.z) < 0.74
  }
  /** The pot under the finger; what is thrown near it falls in. */
  over(x: number, y: number): Pot | null {
    const p = this.ray(x, y, 1)
    if (p.z > -1.15 || p.z < -4) return null
    return Math.abs(p.x) > 2.7 ? null : p.x < 0.05 ? 'pot' : 'pan'
  }

  /** Something hangs on the finger. */
  carry(load: Load | null, x = 0, y = 0): void {
    if (!load) {
      if (this.carried?.mesh) this.scene.remove(this.carried.mesh)
      if (this.carried) this.dropped = this.carried.at.clone()
      this.carried = null
      return
    }
    if (!this.carried) {
      let mesh: Object3D | null = null
      if (load.k === 'food') mesh = this.add(food(load.food, load.cut, 'raw', load.fill))
      this.carried = { load, mesh, at: new Vector3() }
    }
    this.carried.at.copy(this.ray(x, y, 1.15))
  }

  /** From now on this kitchen is on the screen. */
  enter(k: Kitchen): void {
    for (const b of this.bits.values()) this.scene.remove(b.mesh)
    this.bits.clear()
    this.pours = []
    this.kitchen = k
    this.cut = k.board?.cut ?? 0
    this.dropped = null
    this.flared = flares(k.pan)
    this.boiled = 0
    this.covered = -9
    for (const p of this.puffs) p.age = 9
    for (const id of POTS) {
      const { water, salt, sugar } = k[id]
      this.hobs[id].was = { water, salt, sugar }
      ;(this.hobs[id].liquid.material as MeshLambertMaterial).color.set(broth(k[id]))
    }
    this.sync(k, true)
    this.look = 'kitchen'
    this.aim()
  }
  /** The dish on its plate; `open` lifts the lid. */
  serve(v: Vessel, open: boolean): void {
    if (this.look !== 'plate' || !open) {
      this.served.clear()
      v.items.forEach((i, n) => {
        if (melted(i, v)) return
        const m = this.add(food(i.food, spread(i) ? -1 : i.cut, state(i), i.fill), this.served)
        const a = n * 2.4
        const wide = n ? 0.42 + (n % 3) * 0.17 : 0
        m.position.set(Math.cos(a) * wide, isWet(v) ? 0.17 : 0.13 + (n > 3 ? 0.1 : 0), Math.sin(a) * wide)
        m.scale.setScalar(i.cut || spread(i) ? 1.1 : 0.9)
        m.rotation.y = a
      })
      this.soup.visible = isWet(v)
      ;(this.soup.material as MeshLambertMaterial).color.set(broth(v))
      this.open = 0
    }
    if (open && !this.open) this.open = 0.001
    this.look = 'plate'
    this.aim()
  }

  /** New meshes for new things, and none for what is gone. */
  private sync(k: Kitchen, still = false): void {
    const there = new Set<Item>()
    const put = (item: Item, to: Vector3, pot: Pot | null) => {
      there.add(item)
      const s = state(item)
      // An egg is broken as it falls in.
      const cut = pot && spread(item) ? -1 : !pot && item.food === 'flour' && !item.fill ? -2 : item.cut
      const look = `${cut}${s}${item.fill ?? ''}`
      let b = this.bits.get(item)
      if (!b) {
        const from = this.dropped ?? PLACE[item.food].clone().setY(0.4)
        this.dropped = null
        this.bits.set(item, (b = { mesh: this.add(food(item.food, cut, s, item.fill)), from: still ? to : from, to, at: still ? -9 : this.now, look, bob: this.bits.size * 1.7 }))
      }
      if (b.look !== look) {
        b.mesh.geometry = food(item.food, cut, s, item.fill)
        b.look = look
      }
      if (b.to.distanceToSquared(to) > 0.0001) {
        // From the board into a pot, and only then: in the pot all lies where it fell.
        if (pot && b.to.z < -1) return
        b.from = this.dropped ?? b.mesh.position.clone()
        this.dropped = null
        b.to = to
        b.at = this.now
      }
    }
    for (const id of POTS)
      k[id].items.forEach((item, n) => {
        const a = n * 2.4
        const wide = n ? 0.44 + (n % 2) * 0.12 : 0.08
        put(item, new Vector3(X[id] + Math.cos(a) * wide, 0.55 + (id === 'pot' ? 0.14 : 0.1) + (n > 3 ? 0.12 : 0), BACK + Math.sin(a) * wide), id)
      })
    if (k.board) put(k.board, new Vector3(BOARD.x - 0.1, BOARD.y, BOARD.z), null)
    for (const [item, b] of this.bits)
      if (!there.has(item)) {
        this.scene.remove(b.mesh)
        this.bits.delete(item)
      }
    if ((k.board?.cut ?? 0) > this.cut && !k.board!.fill) this.chop = 1
    this.cut = k.board?.cut ?? 0
  }

  draw(dt: number): void {
    this.now += dt
    if (this.look === 'kitchen' && this.kitchen) this.cook(this.kitchen, dt)
    else {
      if (this.open) this.open = Math.min(1, this.open + dt * (this.calm ? 9 : 1.3))
      const up = this.open * this.open * (3 - 2 * this.open)
      this.lid.visible = this.open < 1
      this.lid.position.set(up * 2.6, up * 3.4, 0)
      this.lid.rotation.z = -up * 0.9
      if (this.open > 0.2 && this.served.children.length && Math.random() < dt * 3) this.puff(FAR + (Math.random() - 0.5) * 1.4, 0.7, (Math.random() - 0.5), '#ffffff', 0.7)
      this.aim()
    }
    for (const p of this.puffs) {
      if (p.age > p.life) {
        p.s.visible = false
        continue
      }
      p.age += dt
      const t = Math.min(1, p.age / p.life)
      p.s.visible = true
      p.s.position.x = p.x + (this.calm ? 0 : Math.sin(p.age * 2 + p.z * 9) * 0.12)
      p.s.position.y += dt * p.high
      p.s.scale.setScalar(p.size * (0.45 + t * 1.1))
      p.s.material.opacity = 0.62 * Math.sin(t * Math.PI)
    }
    const began = performance.now()
    this.renderer.render(this.scene, this.camera)
    // An old phone gets fewer pixels, once.
    if (!this.slow && ++this.frames > 90 && (dt > 0.045 || performance.now() - began > 30) && (this.frames += 20) > 900) {
      this.slow = 1
      this.resize(this.target.clientWidth, this.target.clientHeight)
    }
  }
  private puff(x: number, y: number, z: number, color: string, high = 0.7, size = 1): void {
    const p = this.puffs.find((q) => q.age > q.life)
    if (!p) return
    Object.assign(p, { age: 0, life: 1.7 + Math.random(), x, z, size, high })
    p.s.position.set(x, y, z)
    p.s.material.color.set(color)
  }

  private cook(k: Kitchen, dt: number): void {
    const { now, calm, carried } = this
    this.sync(k)
    const held = carried?.load
    for (const id of POTS) {
      const v = k[id]
      const h = this.hobs[id]
      h.knob.rotation.z += ((v.on ? -Math.PI / 2 : 0) - h.knob.rotation.z) * Math.min(1, dt * 14)
      h.flames.forEach((f, i) => {
        f.visible = v.on
        f.scale.setScalar(calm ? 1 : 0.8 + Math.sin(now * 17 + i * 2) * 0.22)
      })
      const lifted = held?.k === 'pot' && held.to === id ? carried!.at : null
      const [gx, gy, gz] = lifted ? [lifted.x, 0.9, lifted.z] : [X[id], 0.55, BACK]
      h.group.position.set(gx, gy, gz)
      const boils = v.on && v.items.some((i) => i.heat > 3)
      const milk = v.items.some((i) => i.food === 'milk')
      const level = (id === 'pot' ? 0.24 + Math.min(3, v.water + +milk) * 0.19 : 0.1 + Math.min(3, v.water + +milk) * 0.06) + (boils && !calm ? Math.sin(now * 11) * 0.008 : 0)
      h.liquid.visible = isWet(v)
      h.liquid.position.y += (level - h.liquid.position.y) * Math.min(1, dt * 8)
      ;(h.liquid.material as MeshLambertMaterial).color.lerp(new Color(broth(v)), Math.min(1, dt * 0.8))
      v.items.forEach((item) => {
        const b = this.bits.get(item)
        if (!b) return
        b.mesh.visible = !melted(item, v) // it was hidden while the finger carried it from the board
        const p = Math.min(1, (now - b.at) * 2.4)
        const { position } = b.mesh
        position.lerpVectors(b.from, b.to, p)
        if (p < 1) {
          position.y += Math.sin(p * Math.PI) * 1.1
          b.mesh.rotation.y = calm ? 0 : p * 5
          return
        }
        // It swims with its top out, or jumps a little in the hot pan.
        if (isWet(v)) position.y = Math.max(position.y, 0.55 + h.liquid.position.y - (item.cut ? 0 : 0.2)) + (boils && !calm ? Math.sin(now * 5 + b.bob) * 0.03 : 0)
        else if (v.on && !calm) position.y += Math.max(0, Math.sin(now * 13 + b.bob * 3)) * 0.03
        position.x += gx - X[id]
        position.y += gy - 0.55
        position.z += gz - BACK
      })
      // White steam is good, dark smoke is not, and before it burns the smoke is brown.
      const worst = v.items.some(isBurnt) ? '#5b4b50' : v.items.some((i) => browned(i) > 0.68) ? '#b99677' : '#ffffff'
      if (v.on && (v.water || v.items.length) && Math.random() < dt * (v.items.some(isReady) ? 5 : 2)) this.puff(X[id] + (Math.random() - 0.5) * 0.9, id === 'pot' ? 1.75 : 1.1, BACK + (Math.random() - 0.5) * 0.7, worst)
      for (const what of ['water', 'salt', 'sugar'] as const) {
        // Whoever pours by hand holds the jug; in the show it goes by itself.
        if (v[what] > h.was[what] && !(held?.k === 'tool' && held.tool === what)) this.pours.push({ tool: what, to: id, at: now })
        if (v[what] > h.was[what] && what !== 'water') for (let i = 0; i < 3; i++) this.puff(X[id] + (Math.random() - 0.5) * 0.4, 2, BACK, '#fffaf0', -1.1, 0.35)
        h.was[what] = v[what]
      }
    }
    // A white cap grows on a pot that is about to run over.
    const rise = Math.max(0, (k.pot.boil - BOIL_S + FOAM_S) / FOAM_S)
    this.foam.visible = rise > 0
    this.foam.position.set(X.pot, 1.02 + rise * 0.66 + (calm ? 0 : Math.sin(now * 9) * 0.03), BACK)
    this.foam.scale.set(0.9 + rise * 0.16, 0.6 + rise * 0.5, 0.9 + rise * 0.16)
    if (this.boiled > BOIL_S - 1 && !k.pot.boil && !k.pot.on) for (let i = 0; i < 12; i++) this.puff(X.pot + Math.cos(i) * 1.1, 1.4, BACK + Math.sin(i) * 1.1, '#ffffff', i % 2 ? 0.9 : -0.6, 1.3)
    this.boiled = k.pot.boil
    const burns = flares(k.pan)
    this.blaze.forEach((f, i) => {
      f.visible = burns
      const high = (0.8 + (k.pan.fat - 3) * 0.12) * (calm ? 1 : 0.75 + Math.sin(now * 15 + i * 2.1) * 0.3)
      f.scale.set(1, high, 1)
      f.position.y = 0.65 + high / 2
    })
    if (burns && Math.random() < dt * 9) this.puff(X.pan + Math.random() - 0.5, 1.9, BACK, '#4b3d42', 1.3, 1.3)
    if (this.flared && !burns && k.pan.items.length && !k.pan.items.every(isBurnt)) this.covered = now
    // All has been black already: the lid came late, but it came.
    else if (this.flared && !burns && k.pan.items.length) for (let i = 0; i < 8; i++) this.puff(X.pan + Math.cos(i) * 0.6, 1.2, BACK + Math.sin(i) * 0.6, '#3a2c2b', 1.1, 1.5)
    this.flared = burns
    const since = now - this.covered
    this.cover.visible = since < 1.6
    this.cover.position.set(X.pan, 0.92 + (since < 0.2 ? (0.2 - since) * 7 : since > 1.2 ? (since - 1.2) * 6 : 0), BACK)
    const { board } = k
    const b = board && this.bits.get(board)
    if (b) {
      const p = Math.min(1, (now - b.at) * 3)
      b.mesh.position.lerpVectors(b.from, b.to, p)
      if (p < 1) b.mesh.position.y += Math.sin(p * Math.PI) * 0.6
      b.mesh.visible = !(held?.k === 'food' && carried?.mesh && this.lent)
    }
    this.pours = this.pours.filter((p) => now - p.at < 0.55)
    for (const [id, g] of Object.entries(this.tools) as [Tool, Group][]) {
      const auto = this.pours.find((p) => p.tool === id)
      const mine = held?.k === 'tool' && held.tool === id
      const over = mine ? carried!.at.z < -1.15 : !!auto
      const [x, y, z] = mine ? [carried!.at.x - (over ? 0.45 : 0), over ? 2.1 : 1.1, carried!.at.z + (over ? 0.2 : 0)] : auto ? [X[auto.to] - 0.5, 2.1, BACK] : [TOOLS[id], 0, 0.3]
      const s = Math.min(1, dt * (mine ? 22 : 13))
      g.position.x += (x - g.position.x) * s
      g.position.y += (y - g.position.y) * s
      g.position.z += (z - g.position.z) * s
      g.rotation.z += ((over ? (id === 'taste' ? -0.3 : -1.7) : 0) - g.rotation.z) * s
    }
    if (carried?.mesh) {
      carried.mesh.position.lerp(carried.at, 0.6)
      if (carried.mesh.position.distanceTo(carried.at) > 2) carried.mesh.position.copy(carried.at)
    }
    this.chop = Math.max(0, this.chop - dt * 5)
    this.knife.position.x += ((this.chop ? BOARD.x : -0.54) - this.knife.position.x) * Math.min(1, dt * 18)
    this.knife.position.y = 0.18 + Math.sin(this.chop * Math.PI) * 0.45
  }
  /** What is on the board has been taken off it, and hangs on the finger. */
  lent = false

  dispose(): void {
    this.renderer.dispose()
  }
}

const state = (i: Item): State => (isBurnt(i) ? 'burnt' : browned(i) > 0.68 ? 'brown' : isReady(i) ? 'ready' : 'raw')
/** Milk among other things is only the colour of the soup. */
const melted = (i: Item, v: Vessel) => i.food === 'milk' && isWet(v)
const spread = (i: Item) => !i.fill && LOOSE.includes(i.food)
/** The colour tells more than one would think: a beetroot colours everything. */
function broth(v: Vessel): string {
  const warm = (f: Food) => v.items.some((i) => i.food === f && i.heat > 2)
  if (warm('beet')) return '#b43a63'
  if (warm('berry')) return '#a8334e'
  if (warm('pumpkin')) return '#eda04a'
  if (v.items.some((i) => i.food === 'milk')) return '#fbf6ea'
  return v.items.some((i) => i.heat > 5) ? '#e0bd74' : v.items.some((i) => i.heat > 1) ? '#c3cfb4' : '#9ccad4'
}
