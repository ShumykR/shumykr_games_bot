/** The Black Sea as a grid. The picture of it, src/web/sub/chart.webp, is drawn over the same cells. */
import type { Cell, Heading } from './types'

export const COLS = 12
export const ROWS = 10

const GRID = [
  '............',
  '....#.......',
  '..####......',
  '..###.......',
  '..#####...##',
  '.#######.###',
  '.###########',
  '############',
  '############',
  '#######...##',
]
const LETTERS = 'АБВГДЕЖЗИКЛМ'
const STEP: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]]

export const col = (cell: Cell) => cell % COLS
export const row = (cell: Cell) => Math.floor(cell / COLS)
export const cellAt = (c: number, r: number): Cell => c + r * COLS

export const isSea = (c: number, r: number) => GRID[r]?.[c] === '#'
export const SEA: Cell[] = Array.from({ length: COLS * ROWS }, (_, cell) => cell).filter((cell) => isSea(col(cell), row(cell)))

export const cellName = (cell: Cell) => `${LETTERS[col(cell)]}-${row(cell) + 1}`
export const colName = (c: number) => LETTERS[c]

/** The next cell that way, or null for land and the edge. */
export function step(cell: Cell, heading: Heading): Cell | null {
  const c = col(cell) + STEP[heading][0]
  const r = row(cell) + STEP[heading][1]
  return isSea(c, r) ? cellAt(c, r) : null
}
export const offset = (heading: Heading): [number, number] => STEP[heading]

/** Nine districts, three by three: 0 is the north-west. */
export const district = (cell: Cell) => Math.floor(col(cell) / 4) + 3 * Math.min(2, Math.floor(row(cell) / 4))

/** Steps of the grid between two cells, over land too. */
export const steps = (a: Cell, b: Cell) => Math.abs(col(a) - col(b)) + Math.abs(row(a) - row(b))
/** The same with diagonals counting as one: how a blast spreads. */
export const spread = (a: Cell, b: Cell) => Math.max(Math.abs(col(a) - col(b)), Math.abs(row(a) - row(b)))
