import type { PlayerId } from '../../engine/types'

export const INK = '#2e2a2b'

export const OWNER_FILL: Record<'0' | '1' | 'null', string> = { 0: '#ffb02e', 1: '#e5322d', null: '#bdb5ab' }

export const ownerFill = (owner: PlayerId | null) => OWNER_FILL[`${owner}`]

/** Region tints for the inner frame; chosen to stay apart from the owner colours. */
const REGION_TINTS = ['#2f9e44', '#1971c2', '#8e44ad', '#0c8599', '#e64980', '#5f3dc4', '#66a80f']

export const regionTint = (index: number) => REGION_TINTS[index % REGION_TINTS.length]
