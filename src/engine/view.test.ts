import { describe, expect, it } from 'vitest'
import { makeState } from './fixtures'
import { eventsFor, viewFor } from './index'
import type { GameEvent } from './types'

const s = makeState({}, { phase: 'draw', hands: [['assault'], ['sabotage', 'retreat']], drawChoice: ['fortify', 'mobilize'] })

describe('viewFor', () => {
  it('shows own hand and only the count of the opponent cards', () => {
    const v = viewFor(s, 0)
    expect(v).toMatchObject({ you: 0, hand: ['assault'], opponentCards: 2, drawChoice: ['fortify', 'mobilize'] })
    expect(v).not.toHaveProperty('hands')
    // card names as array items: "retreat" and "assault" are also flag keys of the state
    expect(JSON.stringify(v)).not.toMatch(/"(sabotage|retreat)"[,\]]/)
  })

  it('hides the draw choice of the opponent', () => {
    const v = viewFor(s, 1)
    expect(v).toMatchObject({ you: 1, hand: ['sabotage', 'retreat'], opponentCards: 1, drawChoice: null })
    expect(JSON.stringify(v)).not.toMatch(/"(assault|fortify|mobilize)"[,\]]/)
  })

  it('does not share objects with the state', () => {
    const v = viewFor(s, 0)
    v.cells.r0c0.units = 99
    v.hand.push('retreat')
    expect(s.cells.r0c0.units).toBe(3)
    expect(s.hands[0]).toEqual(['assault'])
  })
})

describe('eventsFor', () => {
  const events: GameEvent[] = [
    { t: 'draw', player: 0, card: 'assault' },
    { t: 'draw', player: 1, card: 'retreat' },
    { t: 'card', player: 1, card: 'sabotage', target: 'r0c0' },
  ]

  it('hides the cards the opponent drew but not the cards they played', () => {
    expect(eventsFor(events, 0)).toEqual([events[0], { t: 'draw', player: 1, card: null }, events[2]])
    expect(events[1]).toMatchObject({ card: 'retreat' })
  })
})
