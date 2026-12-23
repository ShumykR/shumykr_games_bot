import type { CardType } from './types'

/** Every balance number of the game. */
export const CONFIG = {
  dieSides: 6,
  maxRounds: 10,

  startTerritoriesFirst: 6,
  startTerritoriesSecond: 7,
  startUnits: 2,
  neutralUnitsMin: 1,
  neutralUnitsMax: 2,
  capitalUnits: 3,
  capitalMinCap: 4,
  capitalMinDistance: 3,

  /** Attacks per turn: the row with the latest round already reached applies. */
  attackSchedule: [
    { fromRound: 1, attacks: 3 },
    { fromRound: 5, attacks: 4 },
    { fromRound: 8, attacks: 5 },
  ],
  /** The very first turn of the game. */
  firstTurnAttacks: 2,
  /** Maps with at least this many territories start with more land and allow more attacks. */
  largeMap: {
    fromTerritories: 60,
    startTerritoriesFirst: 16,
    startTerritoriesSecond: 16,
    attackSchedule: [
      { fromRound: 1, attacks: 5 },
      { fromRound: 5, attacks: 6 },
      { fromRound: 8, attacks: 8 },
    ],
    firstTurnAttacks: 2,
  },
  /** Extra attacks for taking the enemy's capital from them. */
  capitalCaptureAttacks: 1,
  minAttackUnits: 2,
  airborneDistance: 2,

  territoriesPerReinforcement: 2,
  minIncome: 1,
  /** Catch-up income: 1 per this many territories fewer than the opponent, rounded up... */
  catchUpTerritories: 2,
  /** ...at most this much... */
  catchUpMax: 3,
  /** ...and only up to this round. */
  catchUpLastRound: 7,
  capitalDefenseBonus: 1,
  capitalLossPenalty: 2,

  handLimit: 3,
  drawChoiceSize: 2,
  assaultBonus: 1,
  fortifyBonus: 1,
  sabotageDamage: 1,
  mobilizeBonus: 2,
} as const

/** The numbers that depend on the size of the map. */
export const sizeRules = (territories: number) => (territories >= CONFIG.largeMap.fromTerritories ? CONFIG.largeMap : CONFIG)

/** Cards are drawn at random from this set, each equally likely. */
export const CARD_TYPES: readonly CardType[] = ['assault', 'airborne', 'fortify', 'sabotage', 'mobilize', 'retreat']
