/**
 * The rules of the broken phone. Three or more write a phrase each and pass the chains around.
 * Two are given phrases by the game: with their own the second guess would be their own phrase.
 */
import type { Entry, Match, StepKind, Task, Value } from './types'

export const STEP_MS: Record<StepKind, number> = { write: 45_000, draw: 90_000, guess: 45_000 }

const MIN_STEPS = 4
const DUEL_ROUNDS = 3

const isDuel = (m: Match) => m.players === 2
const kindOf = (m: Match, step: number): StepKind => {
  if (isDuel(m)) return step % 2 ? 'guess' : 'draw'
  return step === 0 ? 'write' : step % 2 ? 'draw' : 'guess'
}

function chainOf(m: Match, player: number): number {
  if (isDuel(m)) return 2 * Math.floor(m.step / 2) + (m.step % 2 ? 1 - player : player)
  return (((player - m.step) % m.players) + m.players) % m.players
}

export function createMatch(players: number, phrase: () => string): Match {
  const duel = players === 2
  const chains: Entry[][] = Array.from({ length: duel ? DUEL_ROUNDS * 2 : players }, () => (duel ? [{ by: null, kind: 'write', value: phrase() }] : []))
  return { players, step: 0, steps: duel ? DUEL_ROUNDS * 2 : Math.max(MIN_STEPS, players), chains, pending: Array(players).fill(null) }
}

export const isOver = (m: Match): boolean => m.step >= m.steps

export function taskOf(m: Match, player: number): Task {
  const chain = chainOf(m, player)
  return { step: m.step, kind: kindOf(m, m.step), chain, prompt: m.chains[chain].at(-1)?.value ?? null }
}

/** A draft, «done», or taking it back. A message for another step comes too late and changes nothing. */
export function put(m: Match, player: number, step: number, value: Value, ready: boolean): Match {
  if (isOver(m) || step !== m.step || player < 0 || player >= m.players) return m
  if (Array.isArray(value) !== (kindOf(m, step) === 'draw')) return m
  return { ...m, pending: m.pending.map((p, i) => (i === player ? { value, ready } : p)) }
}

export const allReady = (m: Match): boolean => m.pending.every((p) => p?.ready)

/** Ends the step: whatever each player has made counts, and the game fills in the rest. */
export function closeStep(m: Match, phrase: () => string): Match {
  if (isOver(m)) return m
  const chains = m.chains.map((c) => [...c])
  const kind = kindOf(m, m.step)
  for (let player = 0; player < m.players; player++) {
    const value = m.pending[player]?.value
    const made = value !== undefined && value.length > 0
    const fill = () => (kind === 'write' ? phrase() : kind === 'draw' ? [] : '…')
    chains[chainOf(m, player)].push({ by: player, kind, value: made ? value : fill(), ...(made ? {} : { auto: true as const }) })
  }
  return { ...m, step: m.step + 1, chains, pending: Array(m.players).fill(null) }
}
