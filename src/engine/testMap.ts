import type { MapDef, TerritoryDef } from './types'

// A 4x4 grid for tests. Ids are r<row>c<col>; neighbours are orthogonal; regions are the 2x2 quadrants.
const CAPS = [
  [4, 3, 2, 3],
  [2, 5, 3, 4],
  [3, 2, 4, 2],
  [5, 3, 2, 4],
]
const SIZE = 100

const name = (text: string) => ({ uk: text, en: text })

const territories: TerritoryDef[] = CAPS.flatMap((row, r) =>
  row.map((cap, c) => ({
    id: `r${r}c${c}`,
    name: name(`r${r}c${c}`),
    path: `M${c * SIZE} ${r * SIZE}h${SIZE}v${SIZE}h${-SIZE}Z`,
    label: [c * SIZE + SIZE / 2, r * SIZE + SIZE / 2] as [number, number],
    cap,
    neighbors: [
      [r - 1, c],
      [r + 1, c],
      [r, c - 1],
      [r, c + 1],
    ]
      .filter(([y, x]) => y >= 0 && y < 4 && x >= 0 && x < 4)
      .map(([y, x]) => `r${y}c${x}`),
    region: (r < 2 ? 'n' : 's') + (c < 2 ? 'w' : 'e'),
  })),
)

export const testMap: MapDef = {
  id: 'ukraine',
  name: name('Test'),
  width: 4 * SIZE,
  height: 4 * SIZE,
  territories,
  regions: [
    { id: 'nw', name: name('NW'), bonus: 2 },
    { id: 'ne', name: name('NE'), bonus: 1 },
    { id: 'sw', name: name('SW'), bonus: 1 },
    { id: 'se', name: name('SE'), bonus: 2 },
  ],
  seaLinks: [],
}
