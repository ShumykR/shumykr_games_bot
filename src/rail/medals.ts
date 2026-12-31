/** A kind word for everybody at the end of a ride. */
import type { Deed, Unit } from './ride'

/** So much of a deed is already worth a medal; `friend` is for whom nothing else is left. */
const WORTH: Partial<Record<Deed, number>> = { tree: 14, rock: 14, lay: 20, bridge: 4, take: 5, pet: 6, shoo: 3, parcel: 2, give: 34 }
export type Medal = keyof typeof WORTH | 'friend'

/** One for each, all different; the best fit is given first. */
export function medals(units: readonly Unit[]): Medal[] {
  const given: Medal[] = units.map(() => 'friend')
  const all = units.flatMap((u, i) => (Object.keys(WORTH) as Deed[]).map((deed) => ({ i, deed, fit: (u.did?.[deed] ?? 0) / WORTH[deed]! })))
  for (const { i, deed } of all.filter((a) => a.fit > 0).sort((a, b) => b.fit - a.fit)) if (given[i] === 'friend' && !given.includes(deed)) given[i] = deed
  return given
}
