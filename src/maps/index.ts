// Temporary stub: the real maps replace this file.
import type { MapDef, MapId } from '../engine'
import { testMap } from '../engine/testMap'

export const MAP_IDS: MapId[] = ['ukraine']
export const getMap = (_id: MapId): MapDef => testMap
