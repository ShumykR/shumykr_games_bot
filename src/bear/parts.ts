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
