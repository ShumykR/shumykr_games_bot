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
/** The parts of each rider after so many changes. */
export function partsOn(riders: number, turn: number): readonly (readonly Part[])[] {
  if (riders === 2) return [PAIRS[turn % 4], PAIRS[(turn + 2) % 4]]
  const seats = seatsFor(riders)
  return seats.map((_, i) => seats[(i + turn) % seats.length])
}
