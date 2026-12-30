/** Submarines («Тихий хід»): two crews hunt each other blind. Both boats act at once, turn by turn. */
export type Side = 0 | 1
/** Column + row * COLS. */
export type Cell = number
/** North, east, south, west. */
export type Heading = 0 | 1 | 2 | 3
export type System = 'torpedo' | 'sonar' | 'silent'
export type Axis = 'row' | 'col'

export const HEADINGS: Heading[] = [0, 1, 2, 3]
export const SYSTEMS: System[] = ['torpedo', 'sonar', 'silent']

export type Move = { t: 'course'; heading: Heading } | { t: 'silent'; heading: Heading } | { t: 'surface' }
export type Act = { t: 'torpedo'; cell: Cell } | { t: 'sonar'; axis: Axis }

/** What a crew has decided for a turn. Whatever is missing or not allowed is decided by the rules. */
export interface Order {
  move: Move | null
  act: Act | null
  charge: System | null // where the charge of this course goes
  valve: System | null // which valve gives way for the course of the turn before
}

/**
 * What the other crew has learnt about a boat, in the order it happened. A blast is about the place before the
 * move of its turn, a sonar and a district about the place after it.
 */
export type Heard =
  | { t: 'course'; heading: Heading }
  | { t: 'silent' }
  | { t: 'surface'; district: number }
  | { t: 'blast'; cell: Cell; damage: number; fired: boolean } // fired: this boat launched it, so it was in range
  | { t: 'sonar'; axis: Axis; at: number }
  | { t: 'district'; district: number }

export interface Boat {
  cell: Cell
  hull: number
  trail: Cell[] // since the last surfacing, with the present cell last
  charge: Record<System, number>
  charging: System // where the last charge went
  broken: Record<System, boolean[]> // by heading
  owed: Heading | null // the course whose valve gives way this turn
  heading: Heading | null // the last course
  heard: Heard[]
  log: { turn: number; cell: Cell }[] // every cell it has been in
}

export interface Shot {
  turn: number
  by: Side
  cell: Cell
  damage: [number, number]
  miss: number // cells between the blast and the enemy
}

export interface SubState {
  turn: number // the one being played, from 1
  boats: [Boat, Boat]
  shots: Shot[]
  over: { winner: Side | null; abandoned?: true } | null // abandoned: a boat was left by its crew
}

export type SubEvent =
  | { t: 'torpedo'; by: Side; cell: Cell; damage: [number, number] }
  | { t: 'moved'; by: Side; heard: Heard } // as the other crew hears it
  | { t: 'broke'; by: Side; system: System; heading: Heading; mended: boolean }
  | { t: 'sonar'; by: Side; axis?: Axis; at?: number } // the one it touches learns nothing more
  | { t: 'district'; of: Side; district: number }
  | { t: 'over'; winner: Side | null }

/** Everything one crew may know. */
export interface SubView {
  turn: number
  side: Side
  me: Boat
  foe: { hull: number; heard: Heard[] }
  shots: Omit<Shot, 'miss'>[]
  over: SubState['over']
  /** Both routes and the misses, once it is over. */
  reveal: { logs: [Boat['log'], Boat['log']]; shots: Shot[] } | null
}
