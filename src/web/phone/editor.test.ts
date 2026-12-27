import { describe, expect, it } from 'vitest'
import { MAX_FILLS, MAX_OPS, parseDrawing, type Drawing, type Op } from '../../phone/draw'
import { addOp, thin } from './editor'

const dot: Op = { t: 'stroke', c: 0, w: 0, p: [5, 5] }

describe('the editor', () => {
  it('adds what the finger did', () => {
    const { ops, refused } = addOp([], dot)
    expect(ops).toEqual([dot])
    expect(refused).toBe(false)
    expect(parseDrawing(ops)).toEqual(ops)
  })

  it('refuses at the limits and keeps what is drawn', () => {
    const full: Drawing = Array.from({ length: MAX_OPS }, () => dot)
    expect(addOp(full, dot)).toEqual({ ops: full, refused: true })
    const huge: Op = { t: 'stroke', c: 0, w: 0, p: Array(34000).fill(800) }
    expect(addOp([dot], huge)).toEqual({ ops: [dot], refused: true })
  })

  it('frees a full sheet once it has been cleared', () => {
    const full: Drawing = Array.from({ length: MAX_OPS }, () => dot)
    const cleared = addOp(full, { t: 'clear' })
    expect(cleared.refused).toBe(false)
    const after = addOp(cleared.ops, dot)
    expect(after.refused).toBe(false)
    expect(after.ops).toEqual([dot])
    expect(addOp([...full.slice(2), { t: 'clear' }, dot], dot)).toEqual({ ops: [dot, dot], refused: false })
  })

  it('stops at the most pourings a drawing may hold', () => {
    const poured: Drawing = Array.from({ length: MAX_FILLS }, () => ({ t: 'fill', c: 3, x: 1, y: 1 }))
    expect(addOp(poured, poured[0]).refused).toBe(true)
    expect(addOp(poured, dot).refused).toBe(false)
  })

  it('does not clear a blank sheet', () => {
    expect(addOp([], { t: 'clear' }).ops).toEqual([])
    expect(addOp([dot, { t: 'clear' }], { t: 'clear' }).ops).toHaveLength(2)
  })

  it('thins a line but keeps its ends', () => {
    expect(thin([0, 0, 1, 0, 2, 0, 10, 0, 11, 0])).toEqual([0, 0, 10, 0, 11, 0])
    expect(thin([4, 4])).toEqual([4, 4])
  })
})
