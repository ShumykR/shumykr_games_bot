export type PlayerId = 0 | 1
export type Phase = 'attack' | 'maneuver' | 'reinforce' | 'draw' | 'over'
export type CardType = 'assault' | 'airborne' | 'fortify' | 'sabotage' | 'mobilize' | 'retreat'
export type Rng = () => number // [0,1)

export interface L10n {
  uk: string
  en: string
}

export interface TerritoryDef {
  id: string
  name: L10n
  path: string
  label: [number, number]
  cap: number
  neighbors: string[]
  region: string
}

export interface RegionDef {
  id: string
  name: L10n
  bonus: number
}

export interface MapDef {
  id: MapId
  name: L10n
  width: number
  height: number
  territories: TerritoryDef[]
  regions: RegionDef[]
  seaLinks: [string, string][]
}

/** `europe` and `world` are the first versions of those maps: only matches already begun use them. */
export type MapId = 'ukraine' | 'europe2' | 'usa' | 'world2' | 'europe' | 'world'

export interface Cell {
  owner: PlayerId | null
  units: number
}

export interface GameState {
  mapId: MapId
  round: number
  first: PlayerId
  current: PlayerId
  phase: Phase
  attacksLeft: number // attacks still allowed in the 'attack' phase, else 0
  cells: Record<string, Cell>
  capitals: [string, string]
  capitalClaimed: [boolean, boolean]
  hands: [CardType[], CardType[]]
  drawChoice: CardType[] | null
  captured: boolean
  cardPlayed: boolean
  assault: boolean
  retreat: boolean
  mobilize: boolean
  fortified: [string | null, string | null]
  reinforcements: number // available in the 'reinforce' phase, else 0
  winner: PlayerId | 'draw' | null
  endReason: 'elimination' | 'rounds' | 'resign' | 'timeout' | null
}

export type Action =
  | { t: 'attack'; from: string; to: string }
  | { t: 'card'; card: CardType; target?: string; from?: string } // airborne: from+target; fortify, sabotage: target
  | { t: 'endAttack' } // -> maneuver
  | { t: 'maneuver'; from: string; to: string; count: number } // -> reinforce
  | { t: 'skipManeuver' } // -> reinforce
  | { t: 'reinforce'; placements: Record<string, number> } // -> draw or next turn
  | { t: 'pickCard'; index: number }
  | { t: 'resign' }

export type GameEvent =
  | { t: 'attack'; player: PlayerId; from: string; to: string; attack: number[]; defense: number[]; success: boolean; moved: number; airborne: boolean }
  | { t: 'card'; player: PlayerId; card: CardType; target?: string }
  | { t: 'draw'; player: PlayerId; card: CardType | null } // null = hidden from this viewer
  | { t: 'maneuver'; player: PlayerId; from: string; to: string; count: number }
  | { t: 'reinforce'; player: PlayerId; placements: Record<string, number> }
  | { t: 'turn'; player: PlayerId; round: number }
  | { t: 'over'; winner: PlayerId | 'draw' }

export interface GameView extends Omit<GameState, 'hands' | 'drawChoice'> {
  you: PlayerId
  hand: CardType[]
  opponentCards: number
  drawChoice: CardType[] | null // null unless yours
}

export type GameErrorCode =
  | 'game_over'
  | 'not_your_turn'
  | 'wrong_phase'
  | 'bad_territory'
  | 'not_adjacent'
  | 'not_enough_units'
  | 'over_cap'
  | 'bad_count'
  | 'no_card'
  | 'card_already_played'
  | 'bad_action'

export class GameError extends Error {
  constructor(readonly code: GameErrorCode) {
    super(code)
    this.name = 'GameError'
  }
}
