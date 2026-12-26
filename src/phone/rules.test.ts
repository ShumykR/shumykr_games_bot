import { describe, expect, it } from 'vitest'
import { seededRng } from '../engine/testRng'
import { DECK, takePhrase } from './deck'
import { allReady, closeStep, createMatch, isOver, put, STEP_MS, taskOf } from './rules'
import { TEXT_MAX, type Match } from './types'

const phrases = () => {
  let n = 0
  return () => `фраза ${n++}`
}
const line = (i: number) => [{ t: 'stroke' as const, c: 0, w: 0, p: [i, i] }]

/** Plays a match to the end, everyone doing their task. */
function play(players: number) {
  const phrase = phrases()
  let m = createMatch(players, phrase)
  const history: Match[] = []
  while (!isOver(m)) {
    history.push(m)
    for (let i = 0; i < players; i++) {
      const task = taskOf(m, i)
      m = put(m, i, task.step, task.kind === 'draw' ? line(i) : `${task.step}-${i}`, true)
    }
    m = closeStep(m, phrase)
  }
  return { m, history }
}

describe('a match of three or more', () => {
  it('passes the chains around', () => {
    for (let n = 3; n <= 8; n++) {
      const { m, history } = play(n)
      expect(m.steps).toBe(Math.max(4, n))
      expect(m.chains).toHaveLength(n)
      for (const at of history) {
        const chains = Array.from({ length: n }, (_, i) => taskOf(at, i).chain)
        expect(new Set(chains).size).toBe(n)
      }
      for (const chain of m.chains) {
        expect(chain.map((e) => e.kind)).toEqual(Array.from({ length: m.steps }, (_, s) => (s === 0 ? 'write' : s % 2 ? 'draw' : 'guess')))
        const first = chain.slice(0, Math.min(n, 4)).map((e) => e.by)
        expect(new Set(first).size).toBe(first.length)
      }
    }
  })

  it('lets the third of three draw from the other’s guess on their own chain', () => {
    const at = play(3).history[3]
    for (let i = 0; i < 3; i++) expect(taskOf(at, i)).toMatchObject({ chain: i, kind: 'draw' })
  })
})

describe('a match of two', () => {
  it('has three rounds of deck phrases, each drawn and guessed', () => {
    const { m } = play(2)
    expect(m.steps).toBe(6)
    expect(m.chains).toHaveLength(6)
    for (const chain of m.chains) {
      expect(chain.map((e) => e.kind)).toEqual(['write', 'draw', 'guess'])
      expect(chain[0].by).toBeNull()
      expect(chain[1].by).not.toBe(chain[2].by)
    }
    expect(new Set(m.chains.map((c) => c[0].value)).size).toBe(6)
  })
})

describe('tasks', () => {
  it('show only what the step needs', () => {
    const { history } = play(3)
    expect(taskOf(history[0], 0).prompt).toBeNull()
    expect(taskOf(history[1], 0).prompt).toBe('0-2')
    expect(taskOf(history[2], 0).prompt).toEqual(line(2))
    expect(taskOf(play(2).history[0], 0).prompt).toBe('фраза 0')
  })

  it('ignore a late or wrong put', () => {
    const m = createMatch(3, phrases())
    expect(put(m, 0, 1, 'x', true)).toBe(m)
    expect(put(m, 0, 0, line(1), true)).toBe(m)
    expect(put(m, 3, 0, 'x', true)).toBe(m)
    const done = play(3).m
    expect(put(done, 0, done.step, 'x', true)).toBe(done)
  })

  it('are ready only when all are, and ready can be taken back', () => {
    let m = createMatch(3, phrases())
    for (let i = 0; i < 3; i++) m = put(m, i, 0, 'x', true)
    expect(allReady(m)).toBe(true)
    expect(allReady(put(m, 1, 0, 'x', false))).toBe(false)
  })

  it('keep a draft when time is up and fill what is missing', () => {
    let m = createMatch(3, phrases())
    m = put(m, 0, 0, 'чернетка', false)
    m = put(m, 1, 0, '', true)
    m = closeStep(m, () => 'з колоди')
    expect(m.chains.map((c) => c[0])).toEqual([
      { by: 0, kind: 'write', value: 'чернетка' },
      { by: 1, kind: 'write', value: 'з колоди', auto: true },
      { by: 2, kind: 'write', value: 'з колоди', auto: true },
    ])
    expect(m.pending).toEqual([null, null, null])
    m = closeStep(m, () => '')
    expect(m.chains[0][1]).toEqual({ by: 1, kind: 'draw', value: [], auto: true })
    m = closeStep(m, () => '')
    expect(m.chains[0][2]).toEqual({ by: 2, kind: 'guess', value: '…', auto: true })
  })

  it('give a drawing more time', () => {
    expect(STEP_MS).toEqual({ write: 45_000, draw: 90_000, guess: 45_000 })
  })
})

describe('the deck', () => {
  it('has many distinct short phrases', () => {
    expect(DECK.length).toBeGreaterThanOrEqual(200)
    expect(new Set(DECK).size).toBe(DECK.length)
    for (const p of DECK) expect(p.length > 0 && p.length <= TEXT_MAX).toBe(true)
  })

  it('does not repeat until it is exhausted', () => {
    const rng = seededRng(3)
    let used: number[] = []
    const seen = new Set<string>()
    for (let i = 0; i < DECK.length; i++) {
      const next = takePhrase(used, rng)
      used = next.used
      seen.add(next.phrase)
    }
    expect(seen.size).toBe(DECK.length)
    expect(takePhrase(used, rng).used).toHaveLength(1)
  })
})
