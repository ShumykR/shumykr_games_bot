import type { GeoProjection } from 'd3-geo'
import type { L10n, MapId, RegionDef } from '../../src/engine/types.ts'

export interface TerritoryConfig {
  id: string
  name: L10n
  /** Source feature ids (values of `idProperty`) merged into this territory. */
  parts: string[]
  region: string
  cap: number
  /** Moves the computed label, in frame units. */
  nudge?: [number, number]
}

export interface MapConfig {
  id: MapId
  name: L10n
  /** Natural Earth GeoJSON file name, without extension. */
  source: string
  idProperty: string
  projection: () => GeoProjection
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
