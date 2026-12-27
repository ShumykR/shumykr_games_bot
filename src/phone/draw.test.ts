import { describe, expect, it } from 'vitest'
import { drawingBytes, MAX_DRAWING_BYTES, MAX_FILLS, MAX_OPS, parseDrawing, type Drawing, type Op } from './draw'

const VALID: Drawing = [
  { t: 'stroke', c: 0, w: 1, p: [1, 2, 3, 4] },
  { t: 'erase', w: 2, p: [0, 0] },
  { t: 'fill', c: 11, x: 800, y: 0 },
  { t: 'shape', s: 'triangle', c: 3, w: 0, filled: true, a: [10, 10], b: [20, 30] },
  { t: 'clear' },
]

describe('drawings', () => {
  it('round-trip, without anything extra', () => {
    expect(parseDrawing(VALID)).toEqual(VALID)
    expect(parseDrawing([{ t: 'clear', junk: 1 }])).toEqual([{ t: 'clear' }])
  })

  it('are refused when bad', () => {
    const bad: unknown[] = [
      {},
      [{ t: 'spray' }],
      [{ t: 'stroke', c: 12, w: 1, p: [1, 2] }],
      [{ t: 'stroke', c: 0, w: 3, p: [1, 2] }],
      [{ t: 'stroke', c: 0, w: 0, p: [1, 801] }],
      [{ t: 'stroke', c: 0, w: 0, p: [1.5, 2] }],
      [{ t: 'stroke', c: 0, w: 0, p: [1, 2, 3] }],
      [{ t: 'stroke', c: 0, w: 0, p: [] }],
      [{ t: 'shape', s: 'star', c: 0, w: 0, filled: false, a: [1, 1], b: [2, 2] }],
      [{ t: 'shape', s: 'rect', c: 0, w: 0, filled: 1, a: [1, 1], b: [2, 2] }],
      Array.from({ length: MAX_OPS + 1 }, () => ({ t: 'clear' })),
    ]
    for (const v of bad) expect(parseDrawing(v)).toBeNull()
  })

  // Each pouring walks the whole sheet on every phone that shows the picture.
  it('may hold only so many pourings', () => {
    const poured: Op[] = Array.from({ length: MAX_FILLS }, () => ({ t: 'fill', c: 0, x: 1, y: 1 }))
    expect(parseDrawing(poured)).not.toBeNull()
    expect(parseDrawing([...poured, poured[0]])).toBeNull()
  })

  it('are refused over the size limit', () => {
    const big: Op = { t: 'stroke', c: 0, w: 0, p: Array.from({ length: 40000 }, () => 800) }
    expect(drawingBytes([big])).toBeGreaterThan(MAX_DRAWING_BYTES)
    expect(parseDrawing([big])).toBeNull()
  })
})
