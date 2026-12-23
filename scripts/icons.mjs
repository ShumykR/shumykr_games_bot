// Renders the app icons and the link preview image from public/icons/icon.svg and the Ukraine map.
// Usage: node scripts/icons.mjs
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(join(execSync('npm root -g').toString().trim(), 'x.js'))
const { chromium } = require('playwright')

const root = fileURLToPath(new URL('..', import.meta.url))
const read = (file) => readFileSync(join(root, file))
const svg = read('public/icons/icon.svg').toString()
const map = JSON.parse(read('src/maps/ukraine.json'))

// 'any' icons keep the rounded corners; maskable and iOS ones are cut by the system, so the sea fills them.
const square = svg.replace('rx="104"', '')
const maskable = square.replace('<g id="art"', '<g transform="translate(256 256) scale(.78) translate(-256 -256)"><g id="art"').replace('</svg>', '</g></svg>')
const ICONS = [
  ['icon-192.png', svg, 192],
  ['icon-512.png', svg, 512],
  ['maskable-512.png', maskable, 512],
  ['apple-touch-icon.png', square, 180],
]

const font = (subset) => {
  const data = read(`node_modules/@fontsource/rubik/files/rubik-${subset}-900-normal.woff2`).toString('base64')
  const range = subset === 'cyrillic' ? 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116' : 'U+0000-00FF,U+2000-206F'
  return `@font-face { font-family: Rubik; font-weight: 900; src: url(data:font/woff2;base64,${data}); unicode-range: ${range}; }`
}

const fill = (x) => (x < map.width * 0.42 ? '#e5322d' : x > map.width * 0.58 ? '#4c7dff' : '#bdb5ab')
const land = map.territories.map((t) => `<path d="${t.path}" fill="${fill(t.label[0])}"/>`).join('')
const coast = map.territories.map((t) => t.path).join('')
const preview = `<!doctype html><meta charset="utf-8"><style>
  ${font('latin')} ${font('cyrillic')}
  body { margin: 0; width: 1200px; height: 630px; background: #a3e3dc; font-family: Rubik; font-weight: 900; color: #2e2a2b; }
  svg { position: absolute; left: 590px; top: 75px; width: 570px; height: 480px; }
  h1 { position: absolute; left: 64px; top: 180px; margin: 0; font-size: 92px; color: #fff; -webkit-text-stroke: 16px #2e2a2b; paint-order: stroke fill; }
  p { position: absolute; left: 68px; top: 310px; width: 490px; margin: 0; font-size: 36px; line-height: 1.25; }
</style>
<svg viewBox="0 0 ${map.width} ${map.height}" stroke-linejoin="round">
  <path d="${coast}" fill="none" stroke="#d6f5f1" stroke-width="38"/>
  <path d="${coast}" fill="none" stroke="#2e2a2b" stroke-width="14"/>
  <g stroke="#2e2a2b" stroke-width="3">${land}</g>
</svg>
<h1>Conquest</h1>
<p>Стратегія на двох.<br>Захопіть мапу друга</p>`

const browser = await chromium.launch()
const page = await browser.newPage()
for (const [name, source, size] of ICONS) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${source}`)
  await page.screenshot({ path: join(root, 'public/icons', name), omitBackground: true })
}
await page.setViewportSize({ width: 1200, height: 630 })
await page.setContent(preview)
await page.evaluate(() => document.fonts.ready)
await page.screenshot({ path: join(root, 'public/og.png') })
await browser.close()
