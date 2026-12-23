import type { Position } from 'geojson'
import type { L10n, MapId, RegionDef } from '../../src/engine/types.ts'

export interface TerritoryConfig {
  id: string
  name: L10n
  /** Source keys merged into this territory: values of `idProperty`, or results of `key`. */
  parts: string[]
  region: string
  cap: number
  /** Moves the computed label, in frame units. */
  nudge?: [number, number]
}

/** Properties of a source feature. */
export type SourceProperties = Record<string, unknown>
/** Longitude and latitude. */
export type LonLat = [number, number]
/** Places a source point on the plane, y growing downwards. `key` lets insets project differently. */
export type Project = (at: LonLat, key: string) => Position

export interface MapConfig {
  id: MapId
  name: L10n
  /** Natural Earth GeoJSON file name, without extension. */
  source: string
  /** Property holding the source key, unless `key` is given. */
  idProperty?: string
  /** Source key of a feature, given the middle of its largest polygon. Used to split large countries. */
  key?: (properties: SourceProperties, at: LonLat) => string
  /** Polygons to leave out, by their middle point. */
  keep?: (at: LonLat, key: string) => boolean
  projection: () => Project
  /** Cuts the projected land to this box: [x0, y0, x1, y1] in projected units. */
  crop?: () => [number, number, number, number]
  /**
   * For sources finer than the territories: merge first, then drop what is too small,
   * so that tiny source units do not leave holes.
   */
  dissolve?: boolean
  /** Unassigned source keys with at least this area (km²) fail the build. */
  coverage?: number
  /** Longer side of the frame in map units, 1000 unless given. Coordinates keep one decimal. */
  longSide?: number
  /** Visvalingam threshold: triangle area in frame units² below which a vertex is removed. */
  simplify: number
  /** Islands and slivers smaller than this (frame units²) are dropped. */
  minArea: number
  regions: RegionDef[]
  territories: TerritoryConfig[]
  seaLinks: [string, string][]
}

export const territory = (
  id: string,
  region: string,
  cap: number,
  uk: string,
  en: string,
  ...parts: string[]
): TerritoryConfig => ({ id, region, cap, name: { uk, en }, parts })
