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

  minAttackUnits: 2,
  airborneDistance: 2,

  territoriesPerReinforcement: 2,
  minIncome: 1,
  capitalDefenseBonus: 1,
  capitalLossPenalty: 2,

  handLimit: 3,
  drawChoiceSize: 2,
  assaultBonus: 1,
  fortifyBonus: 1,
  sabotageDamage: 1,
  mobilizeBonus: 2,
} as const

/** Cards are drawn at random from this set, each equally likely. */
export const CARD_TYPES: readonly CardType[] = ['assault', 'airborne', 'fortify', 'sabotage', 'mobilize', 'retreat']
