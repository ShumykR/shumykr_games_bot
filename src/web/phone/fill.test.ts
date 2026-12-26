import { describe, expect, it } from 'vitest'
import { floodFill } from './fill'

const W = 10
const sheet = () => new Uint8ClampedArray(W * W * 4).fill(255)
const paint = (data: Uint8ClampedArray, x: number, y: number) => data.set([0, 0, 0, 255], (y * W + x) * 4)
const at = (data: Uint8ClampedArray, x: number, y: number) => [...data.slice((y * W + x) * 4, (y * W + x) * 4 + 3)]

describe('the fill', () => {
  it('stays inside a closed line', () => {
    const data = sheet()
    for (let i = 2; i <= 7; i++) for (const [x, y] of [[i, 2], [i, 7], [2, i], [7, i]]) paint(data, x, y)
    floodFill(data, W, W, 4, 4, [200, 0, 0])
    expect(at(data, 3, 3)).toEqual([200, 0, 0])
    expect(at(data, 6, 6)).toEqual([200, 0, 0])
    expect(at(data, 2, 2)).toEqual([0, 0, 0])
    expect(at(data, 0, 0)).toEqual([255, 255, 255])
  })

  it('takes the soft edge of a line with it, and ends when the colour is already there', () => {
    const data = sheet()
    data.set([220, 220, 220, 255], 0)
    floodFill(data, W, W, 9, 9, [255, 255, 255])
    expect(at(data, 0, 0)).toEqual([255, 255, 255])
  })

  it('ignores a tap off the sheet', () => {
    const data = sheet()
    floodFill(data, W, W, 10, 0, [0, 0, 0])
    expect(at(data, 9, 0)).toEqual([255, 255, 255])
  })
})
