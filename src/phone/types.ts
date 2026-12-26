import type { Drawing } from './draw'

export const MIN_PLAYERS = 2
export const MAX_PLAYERS = 8
export const TEXT_MAX = 100

export type StepKind = 'write' | 'draw' | 'guess'
/** A phrase or a guess, or a drawing. */
export type Value = string | Drawing

export interface Entry {
  by: number | null // null: the deck
  kind: StepKind
  value: Value
  auto?: true // nobody did it: the time ran out
}

export interface Pending {
  value: Value
  ready: boolean
}

export interface Match {
  players: number
  step: number
  steps: number
  chains: Entry[][]
  pending: (Pending | null)[] // by player, for the current step
}

export interface Task {
  step: number
  kind: StepKind
  chain: number
  prompt: Value | null // what to draw or to guess
}
