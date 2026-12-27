/** One chain as a single picture: who wrote, drew and guessed, top to bottom (left to right too when long). */
import { CANVAS, COLORS, type Drawing } from '../../phone/draw'
import type { Entry } from '../../phone/types'
import { renderDrawing } from './render'
import { T } from './text'

const CELL = 720
const PAD = 24
const LINE = 46
const CAPTION = 40
const HEAD = 88
const FOOT = 56
const FONT = 'system-ui, sans-serif'
const INK = COLORS[0]
const PAPER = COLORS[1]

export function wrap(text: string, max: number, measure: (s: string) => number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && measure(`${line} ${word}`) <= max) {
      line = `${line} ${word}`
      continue
    }
    if (line) lines.push(line)
    line = ''
    for (const char of word) {
      if (line && measure(line + char) > max) {
        lines.push(line)
        line = ''
      }
      line += char
    }
  }
  return line || !lines.length ? [...lines, line] : lines
}

/** Where the cells of these heights go: a long chain in one column would be shrunk to nothing by a chat. */
export function layout(heights: number[], cell: number) {
  const columns = heights.length > 4 ? 2 : 1
  const cells: { x: number; y: number }[] = []
  let height = 0
  for (let i = 0; i < heights.length; i += columns) {
    const row = heights.slice(i, i + columns)
    row.forEach((_, n) => cells.push({ x: n * cell, y: height }))
    height += Math.max(...row)
  }
  return { width: columns * cell, height, cells }
}

function drawing(ops: Drawing): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = CANVAS
  renderDrawing(canvas.getContext('2d', { willReadFrequently: true })!, ops)
  return canvas
}

export function chainPicture(entries: Entry[], nicks: string[]): Promise<Blob> {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  const inner = CELL - 2 * PAD
  const phrase = `bold 34px ${FONT}`
  ctx.font = phrase
  const parts = entries.map((e) => {
    const lines = typeof e.value === 'string' ? wrap(e.value, inner, (s) => ctx.measureText(s).width) : null
    return { e, lines, height: CAPTION + (lines ? lines.length * LINE : inner) + PAD }
  })
  const { width, height, cells } = layout(parts.map((p) => p.height), CELL)
  canvas.width = width
  canvas.height = HEAD + height + FOOT
  ctx.fillStyle = PAPER
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = INK
  ctx.fillRect(0, 0, width, HEAD - PAD)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = PAPER
  ctx.font = `bold 34px ${FONT}`
  ctx.fillText(`📞 ${T.title}`, width / 2, (HEAD - PAD) / 2)
  parts.forEach(({ e, lines }, i) => {
    const x = cells[i].x + PAD
    const y = HEAD + cells[i].y
    ctx.fillStyle = COLORS[2]
    ctx.font = `24px ${FONT}`
    ctx.fillText(`${e.by === null ? T.game : nicks[e.by]} ${T.did[e.kind]}${e.auto ? ` · ${T.late}` : ''}`, x + inner / 2, y + CAPTION / 2, inner)
    if (lines) {
      ctx.fillStyle = INK
      ctx.font = phrase
      lines.forEach((line, n) => ctx.fillText(line, x + inner / 2, y + CAPTION + (n + 0.5) * LINE))
    } else {
      ctx.drawImage(drawing(e.value as Drawing), x, y + CAPTION, inner, inner)
      ctx.strokeStyle = INK
      ctx.lineWidth = 3
      ctx.strokeRect(x, y + CAPTION, inner, inner)
    }
  })
  ctx.fillStyle = COLORS[2]
  ctx.font = `24px ${FONT}`
  ctx.fillText(location.host, width / 2, HEAD + height + FOOT / 2)
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('no picture'))), 'image/png'))
}
