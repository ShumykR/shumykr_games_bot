import { describe, expect, it } from 'vitest'
import { layout, wrap } from './album'

const measure = (s: string) => s.length * 10

describe('the picture of a chain', () => {
  it('wraps a phrase by words, and a word that is too long by letters', () => {
    expect(wrap('кіт у чоботях', 80, measure)).toEqual(['кіт у', 'чоботях'])
    expect(wrap('аааааааааааа', 50, measure)).toEqual(['ааааа', 'ааааа', 'аа'])
    expect(wrap('', 50, measure)).toEqual([''])
  })

  it('stands in one column when short and in two when long, rows as tall as their taller half', () => {
    expect(layout([100, 700, 100], 720)).toEqual({ width: 720, height: 900, cells: [{ x: 0, y: 0 }, { x: 0, y: 100 }, { x: 0, y: 800 }] })
    const long = layout([100, 700, 100, 700, 100], 720)
    expect(long.width).toBe(1440)
    expect(long.height).toBe(700 + 700 + 100)
    expect(long.cells[3]).toEqual({ x: 720, y: 700 })
    expect(long.cells[4]).toEqual({ x: 0, y: 1400 })
  })
})
