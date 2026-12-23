import { describe } from 'vitest'
import { getMap } from '../maps'
import { testStrength } from './testGames'

describe('bot on world2', () => testStrength(getMap('world2'), 4))
