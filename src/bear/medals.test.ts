import { expect, it } from 'vitest'
import { medals, newTally, type Tally } from './medals'
import { seatsFor } from './parts'

const tally = (over: Partial<Tally>): Tally => ({ ...newTally(), n: 100, ...over })

it('gives each rider the medal that fits, all different', () => {
  const crew = [tally({ foot: 90, jerk: 20 }), tally({ foot: 40, jerk: 1 }), tally({ hand: 30, twitch: 15, apart: 70 }), tally({ hand: 10, twitch: 1, bells: 12 }), tally({ body: 60 })]
  expect(medals(crew, seatsFor(5))).toEqual(['motor', 'calmFoot', 'ownMind', 'ringer', 'dancer'])
})

it('has a kind word for those who did nothing', () => {
  expect(medals([newTally(), newTally()], seatsFor(2))).toEqual(['dreamyFoot', 'heart'])
  expect(medals([tally({ foot: 50, jerk: 1, hand: 10, apart: 500 })], seatsFor(1))[0]).not.toBe('ownMind')
})
