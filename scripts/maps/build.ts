// Builds src/maps/<id>.json from Natural Earth GeoJSON. Run: npm run build:maps
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type { Feature, FeatureCollection, MultiPolygon, Polygon, Position } from 'geojson'
import polylabel from 'polylabel'
import { feature, merge, neighbors } from 'topojson-client'
import { topology } from 'topojson-server'
import { presimplify, simplify } from 'topojson-simplify'
import type { GeometryCollection, MultiPolygon as TopoMultiPolygon, Topology } from 'topojson-specification'
import type { MapDef } from '../../src/engine/types.ts'
import { clipRing } from './clip.ts'
import type { LonLat, MapConfig } from './config.ts'
import { europe } from './europe.ts'
import { ukraine } from './ukraine.ts'
import { usa } from './usa.ts'
import { world } from './world.ts'

const MAPS: MapConfig[] = [ukraine, europe, usa, world]

const SOURCE_URL = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson'
const root = fileURLToPath(new URL('../..', import.meta.url))

const LONG_SIDE = 1000
const MARGIN = 8
/** Grid on which source vertices are snapped, so that neighbours share them exactly. */
const QUANTIZATION = 1e5

type Shape = Position[][][] // polygons → rings → points

async function loadSource(name: string): Promise<FeatureCollection> {
  const file = `${root}.cache/maps/${name}.json`
  if (!existsSync(file)) {
    const url = `${SOURCE_URL}/${name}.geojson`
    console.log(`downloading ${url}`)
    const response = await fetch(url)
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`)
    await mkdir(`${root}.cache/maps`, { recursive: true })
    await writeFile(file, await response.text())
  }
  return JSON.parse(await readFile(file, 'utf8'))
}

const polygonsOf = (geometry: Polygon | MultiPolygon): Shape =>
  geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates

function ringArea(ring: Position[]): number {
  let sum = 0
  for (let i = 0; i < ring.length; i++) {
    const [ax, ay] = ring[i]
    const [bx, by] = ring[(i + 1) % ring.length]
    sum += ax * by - bx * ay
  }
  return Math.abs(sum) / 2
}

/** Drops small islands and holes; the largest polygon always stays. */
function dropSmall(shape: Shape, minArea: number): Shape {
  const sorted = [...shape].sort((a, b) => ringArea(b[0]) - ringArea(a[0]))
  return sorted
    .filter((polygon, i) => i === 0 || ringArea(polygon[0]) >= minArea)
    .map((polygon) => polygon.filter((ring, i) => i === 0 || ringArea(ring) >= minArea))
}

/** Scales the shapes into a frame with the given longer side. */
function fit(shapes: Shape[], longSide: number): { shapes: Shape[]; width: number; height: number } {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, y] of shapes.flat(3)) {
    x0 = Math.min(x0, x)
    y0 = Math.min(y0, y)
    x1 = Math.max(x1, x)
    y1 = Math.max(y1, y)
  }
  const scale = (longSide - 2 * MARGIN) / Math.max(x1 - x0, y1 - y0)
  const move = ([x, y]: Position): Position => [(x - x0) * scale + MARGIN, (y - y0) * scale + MARGIN]
  return {
    shapes: shapes.map((shape) => shape.map((polygon) => polygon.map((ring) => ring.map(move)))),
    width: Math.round((x1 - x0) * scale + 2 * MARGIN),
    height: Math.round((y1 - y0) * scale + 2 * MARGIN),
  }
}

const multiPolygon = (id: string, coordinates: Shape): Feature<MultiPolygon> => ({
  type: 'Feature',
  id,
  properties: {},
  geometry: { type: 'MultiPolygon', coordinates },
})

function topologyOf(features: Feature[], quantization?: number) {
  const topo = topology({ all: { type: 'FeatureCollection', features } as FeatureCollection }, quantization) as unknown as Topology<{
    all: GeometryCollection
  }>
  return { topo, geometries: topo.objects.all.geometries as TopoMultiPolygon[] }
}

/** One round of corner cutting. Arc ends stay put, so neighbours keep identical borders. */
function smoothArc(arc: Position[]): Position[] {
  const closed = arc[0][0] === arc.at(-1)![0] && arc[0][1] === arc.at(-1)![1]
  const cut = arc.slice(1).flatMap(([bx, by], i) => {
    const [ax, ay] = arc[i]
    return [
      [0.75 * ax + 0.25 * bx, 0.75 * ay + 0.25 * by],
      [0.25 * ax + 0.75 * bx, 0.25 * ay + 0.75 * by],
    ]
  })
  return closed ? [...cut, cut[0]] : [arc[0], ...cut.slice(1, -1), arc.at(-1)!]
}

const round = (n: number) => Math.round(n * 10) / 10

function pathOf(shape: Shape): string {
  return shape
    .flat()
    .map((ring) => {
      const points = ring.map(([x, y]) => `${round(x)} ${round(y)}`)
      const unique = points.filter((p, i) => p !== points[(i + 1) % points.length])
      // Simplification can flatten a tiny ring to nothing.
      return unique.length < 3 ? '' : `M${unique.join('L')}Z`
    })
    .join('')
}

/** Mean of a ring's vertices: enough to tell on which side of a dividing line a polygon lies. */
function middle(ring: Position[]): LonLat {
  const sum = ring.reduce(([x, y], [a, b]) => [x + a, y + b], [0, 0])
  return [sum[0] / ring.length, sum[1] / ring.length]
}

/** Rough area in km² of a longitude/latitude polygon. */
const km2 = (ring: Position[]) => ringArea(ring) * 111.32 ** 2 * Math.cos((middle(ring)[1] * Math.PI) / 180)

/** Source polygons grouped by key, in longitude and latitude. */
function collect(config: MapConfig, source: FeatureCollection): Map<string, Shape> {
  const groups = new Map<string, Shape>()
  for (const f of source.features) {
    const shape = polygonsOf(f.geometry as Polygon | MultiPolygon)
    const largest = shape.reduce((a, b) => (ringArea(b[0]) > ringArea(a[0]) ? b : a))
    const key = config.key ? config.key(f.properties!, middle(largest[0])) : (f.properties?.[config.idProperty!] as string)
    const kept = config.keep ? shape.filter((polygon) => config.keep!(middle(polygon[0]), key)) : shape
    if (!kept.length) continue
    const group = groups.get(key)
    if (group) group.push(...kept)
    else groups.set(key, [...kept])
  }
  return groups
}

function mergeTerritories(config: MapConfig, keys: string[], shapes: Shape[], minArea: number) {
  const detailed = topologyOf(
    shapes.map((shape, i) => multiPolygon(keys[i], shape)),
    QUANTIZATION,
  )
  return config.territories.map((t) => {
    const members = detailed.geometries.filter((g) => t.parts.includes(g.id as string))
    return multiPolygon(t.id, dropSmall(merge(detailed.topo, members).coordinates, minArea))
  })
}

async function build(config: MapConfig): Promise<MapDef> {
  const groups = collect(config, await loadSource(config.source))

  const parts = config.territories.flatMap((t) => t.parts)
  const used = new Set(parts)
  if (config.coverage !== undefined) {
    const missed = [...groups]
      .filter(([key]) => !used.has(key))
      .map(([key, shape]) => [key, Math.round(shape.reduce((sum, polygon) => sum + km2(polygon[0]), 0))] as const)
      .filter(([, area]) => area >= config.coverage!)
    if (missed.length) throw new Error(`${config.id}: unassigned ${missed.map(([k, a]) => `${k} (${a} km²)`).join(', ')}`)
  }

  // Select, project and crop.
  const project = config.projection()
  const longSide = config.longSide ?? LONG_SIDE
  const box = config.crop?.()
  const keys: string[] = []
  const projected: Shape[] = []
  for (const part of parts) {
    const group = groups.get(part)
    if (!group) throw new Error(`${config.id}: no source feature ${part}`)
    const shape = group
      .map((polygon) => {
        const rings = polygon.map((ring) => ring.map((p) => project(p as LonLat, part)))
        return box ? rings.map((ring) => clipRing(ring, box)).filter((ring) => ring.length) : rings
      })
      .filter((polygon) => polygon.length)
    if (!shape.length) continue // cropped away entirely
    keys.push(part)
    projected.push(shape)
  }

  // Frame, drop what is too small to see, frame again without it, and merge over a shared topology.
  let framed: ReturnType<typeof fit>
  let merged: Feature<MultiPolygon>[]
  if (config.dissolve) {
    const united = mergeTerritories(config, keys, fit(projected, longSide).shapes, config.minArea)
    framed = fit(united.map((f) => f.geometry.coordinates), longSide)
    merged = united.map((f, i) => multiPolygon(f.id as string, framed.shapes[i]))
  } else {
    framed = fit(fit(projected, longSide).shapes.map((shape) => dropSmall(shape, config.minArea)), longSide)
    merged = mergeTerritories(config, keys, framed.shapes, config.minArea)
  }

  // Simplify and smooth arc by arc: a shared border is one arc, so no gaps can appear.
  const territories = topologyOf(merged)
  const adjacent = neighbors(territories.geometries)
  const simplified = simplify(presimplify(territories.topo), config.simplify)
  simplified.arcs = simplified.arcs.map(smoothArc)
  const shapes = simplified.objects.all as GeometryCollection

  return {
    id: config.id,
    name: config.name,
    width: framed.width,
    height: framed.height,
    territories: config.territories.map((t, i) => {
      const { geometry } = feature(simplified, shapes.geometries[i]) as Feature<Polygon | MultiPolygon>
      const shape = polygonsOf(geometry)
      const largest = shape.reduce((a, b) => (ringArea(b[0]) > ringArea(a[0]) ? b : a))
      const [x, y] = polylabel(largest, 0.5)
      const [dx, dy] = t.nudge ?? [0, 0]
      const bySea = config.seaLinks.flatMap(([a, b]) => (a === t.id ? [b] : b === t.id ? [a] : []))
      return {
        id: t.id,
        name: t.name,
        path: pathOf(shape),
        label: [round(x + dx), round(y + dy)],
        cap: t.cap,
        neighbors: [...new Set([...adjacent[i].map((n) => config.territories[n].id), ...bySea])].sort(),
        region: t.region,
      }
    }),
    regions: config.regions,
    seaLinks: config.seaLinks,
  }
}

for (const config of MAPS) {
  const map = await build(config)
  const json = JSON.stringify(map)
  await writeFile(`${root}src/maps/${map.id}.json`, json)
  console.log(`${map.id}: ${map.territories.length} territories, ${map.width}x${map.height}, ${(json.length / 1024).toFixed(1)} KB`)
}
