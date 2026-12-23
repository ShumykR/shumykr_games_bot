import type { PlayerId } from '../../engine/types'

export const INK = '#2e2a2b'

export const OWNER_FILL: Record<'0' | '1' | 'null', string> = { 0: '#4c7dff', 1: '#e5322d', null: '#bdb5ab' }

export const ownerFill = (owner: PlayerId | null) => OWNER_FILL[`${owner}`]

/** Region tints for the inner frame; no blues or reds, which belong to the players. */
const REGION_TINTS = ['#2f9e44', '#f59f00', '#8b5e34', '#f783ac', '#c0eb75', '#495057', '#862e9c', '#087f5b', '#ffe066', '#cc5de8', '#a68a64', '#fd7e14']

export const regionTint = (index: number) => REGION_TINTS[index % REGION_TINTS.length]
