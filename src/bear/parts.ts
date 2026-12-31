/** Who is which part of the bear. */
export const PARTS = ['leftFoot', 'rightFoot', 'leftHand', 'rightHand', 'body'] as const
export type Part = (typeof PARTS)[number]
export const MAX_RIDERS = 5

const SEATS: Record<number, readonly (readonly Part[])[]> = {
  1: [['leftFoot', 'rightFoot', 'leftHand', 'rightHand']],
  2: [['leftFoot', 'leftHand'], ['rightFoot', 'rightHand']],
  3: [['leftFoot', 'leftHand'], ['rightFoot', 'rightHand'], ['body']],
  4: [['leftFoot'], ['rightFoot'], ['leftHand'], ['rightHand']],
  5: [['leftFoot'], ['rightFoot'], ['leftHand'], ['rightHand'], ['body']],
}
/** The parts of each rider, by the number of riders. */
export const seatsFor = (riders: number): readonly (readonly Part[])[] => SEATS[Math.min(MAX_RIDERS, Math.max(1, riders))]

/** Changing places, if the riders want it: every so many seconds of the ride each gets the next part. */
export const SWAP_S = 25
export const WARN_S = 3 // they are told so long before
const HELP_S = 2 // and then the bear holds by itself what nobody has taken yet
/** Two riders change more than their side: halves, then one has the feet and the other the hands, and so on round. */
const PAIRS: readonly (readonly Part[])[] = [['leftFoot', 'leftHand'], ['leftFoot', 'rightFoot'], ['rightFoot', 'rightHand'], ['leftHand', 'rightHand']]
export const turnAt = (t: number, swap: boolean | undefined) => (swap ? Math.floor(t / SWAP_S) : 0)
export const helpedAt = (t: number, swap: boolean | undefined) => !!swap && t >= SWAP_S && t % SWAP_S < HELP_S
/** How two riders share the bear: a side each, or one the pedals and the other the bars. Changing places, they may go through both. */
export type Split = 'halves' | 'roles' | 'both'
/** What holds, whatever has been chosen: without changes only one way is possible. */
export const splitOf = (split: Split | undefined, swap: boolean | undefined): Split => (swap ? (split ?? 'both') : split === 'roles' ? 'roles' : 'halves')
/** The parts of each rider after so many changes. */
export function partsOn(riders: number, turn: number, split: Split = 'both'): readonly (readonly Part[])[] {
  if (riders === 2) {
    const round = split === 'both' ? PAIRS : PAIRS.filter((_, i) => i % 2 === (split === 'roles' ? 1 : 0))
    return [0, round.length / 2].map((from) => round[(turn + from) % round.length])
  }
  const seats = seatsFor(riders)
  return seats.map((_, i) => seats[(i + turn) % seats.length])
}
