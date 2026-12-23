import { describe } from 'vitest'
import { getMap } from '../maps'
import { testLegal } from './testGames'

describe('bot on world2', () => testLegal(getMap('world2'), 8, [4, 5, 6, 7]))
