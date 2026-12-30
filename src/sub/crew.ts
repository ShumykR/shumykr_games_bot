/** Who works which instrument. The rules are the same for a crew of any size; only the hands differ. */
import type { Act, Order } from './types'

export const MAX_CREW = 4
export type Station = 'helm' | 'torpedo' | 'charge' | 'sonar' | 'trace' | 'valve'
export const STATIONS: Station[] = ['helm', 'torpedo', 'charge', 'sonar', 'trace', 'valve']

/** By the size of the crew: the instruments of the captain, the radio operator, the engineer and the gunner. */
export const POSTS: Record<number, Station[][]> = {
  1: [STATIONS],
  2: [['helm', 'torpedo', 'charge'], ['trace', 'sonar', 'valve']],
  3: [['helm', 'torpedo'], ['trace', 'sonar'], ['valve', 'charge']],
  4: [['helm'], ['trace', 'sonar'], ['valve'], ['torpedo', 'charge']],
}

/** The player at every instrument. */
export type Duty = Record<Station, number>

/** `crew` in the order of the posts. The instruments of whoever is away go to the first who is not. */
export function dutyOf(crew: { id: number; online: boolean }[]): Duty {
  const posts = POSTS[crew.length]
  const standIn = crew.find((m) => m.online)
  return Object.fromEntries(
    STATIONS.map((station) => {
      const member = crew[posts.findIndex((post) => post.includes(station))]
      return [station, (member.online ? member : (standIn ?? member)).id]
    }),
  ) as Duty
}

export const stationOf = (act: Act): Station => act.t

/** The order of the crew after one of them has sent theirs: only what is in their hands counts. */
export function give(order: Order, from: Order, holds: (station: Station) => boolean): Order {
  const next = { ...order }
  if (holds('helm')) next.move = from.move
  if (holds('charge')) next.charge = from.charge
  if (holds('valve')) next.valve = from.valve
  // One torpedo or one sonar a turn: what a mate has made ready first stays.
  const taken = order.act !== null && !holds(stationOf(order.act))
  if (!taken) next.act = from.act && holds(stationOf(from.act)) ? from.act : null
  return next
}
