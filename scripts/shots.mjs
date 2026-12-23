// Plays a seeded match in headless Chromium and saves screenshots of the match screen.
// Usage: node scripts/shots.mjs [output dir]
import { mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const { chromium } = createRequire(import.meta.url)('playwright')
const root = fileURLToPath(new URL('..', import.meta.url))
const out = process.argv[2] ?? join(tmpdir(), 'conquest-shots')
const SEED = Number(process.env.SEED ?? 5)
const map = JSON.parse(readFileSync(new URL('../src/maps/ukraine.json', import.meta.url)))
mkdirSync(out, { recursive: true })

const server = await createServer({ root, logLevel: 'error', server: { port: 0 } })
await server.listen()
const url = `http://localhost:${server.httpServer.address().port}/bot?seed=${SEED}`
const browser = await chromium.launch()
const problems = []

async function open(width, height) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 2,
    hasTouch: width < 600,
    isMobile: width < 600,
    // Stills only: without motion the board is current as soon as the dice close.
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  await page.clock.install()
  await page.goto(url)
  await page.locator('.counter').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
  await settle(page)
  return page
}

/** Lets the opponent move, dice close and the camera stop. */
async function settle(page, ms = 600) {
  await page.clock.runFor(ms)
  await page.waitForTimeout(350)
}

const shot = async (page, name) => {
  await page.screenshot({ path: `${out}/${name}.png` })
  console.log(`${out}/${name}.png`)
}

const state = (page) =>
  page.evaluate(() => ({
    cells: Object.fromEntries(
      [...document.querySelectorAll('.counter')].map((c) => [c.dataset.id, { owner: c.dataset.owner, units: +c.dataset.units, cap: +c.dataset.cap }]),
    ),
    phase: document.querySelector('.phases [aria-current]')?.textContent,
    myTurn: !document.querySelector('.action-bar .primary.waiting'),
    drawing: !!document.querySelector('.draw-choice'),
    over: !!document.querySelector('.result-overlay'),
    dice: !!document.querySelector('.dice-overlay'),
  }))

const counter = (page, id) => page.locator(`.counter[data-id="${id}"]`)

/** Where a territory's counter can be tapped, or null if it is off screen. */
async function onScreen(page, id) {
    const box = await counter(page, id).boundingBox()
    const board = await page.locator('.map').boundingBox()
    const corner = await page.locator('.overview-button').boundingBox()
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    // The whole counter must show, not just its centre.
    const visible = x > board.x + 30 && x < board.x + board.width - 30 && y > board.y + 30 && y < board.y + board.height - 30
    const covered = x > corner.x - 4 && y > corner.y - 4
    return visible && !covered ? { x, y } : null
}

/** Goes back to the opening zoom, so that shots show the map as a player sees it. */
async function zoomHome(page) {
  const button = page.locator('.overview-button')
  if ((await button.getAttribute('aria-label')) !== 'До столиці') return
  await button.click()
  await settle(page)
}

/** Taps a territory's counter; if it is off screen, switches to the overview first. */
async function tap(page, id) {
  let point = await onScreen(page, id)
  if (!point) {
    await page.locator('.overview-button').click()
    await settle(page)
    point = await onScreen(page, id)
  }
  if (!point) throw new Error(`cannot reach ${id}`)
  await page.mouse.click(point.x, point.y)
  await page.clock.runFor(60)
  await page.waitForTimeout(60)
}

const neighbours = (id) => map.territories.find((t) => t.id === id).neighbors

/** The most lopsided attack available, as [from, to]. */
function bestAttack(s) {
  let best = null
  for (const [id, cell] of Object.entries(s.cells)) {
    if (cell.owner !== '0' || cell.units < 2) continue
    for (const n of neighbours(id)) {
      const target = s.cells[n]
      const edge = cell.units - target.units
      if (target.owner !== '0' && (!best || edge > best.edge)) best = { from: id, to: n, edge }
    }
  }
  return best
}

const primary = async (page) => {
  await page.locator('.action-bar .primary').click()
  await settle(page, 80)
}

const skipDice = async (page) => {
  if (await page.locator('.dice-overlay').count()) await page.locator('.dice-overlay').click()
  await page.clock.runFor(30)
}

async function waitForMyTurn(page) {
  for (let i = 0; i < 80; i++) {
    const s = await state(page)
    if (s.over || (s.myTurn && !s.dice)) return s
    await page.clock.runFor(700)
  }
  throw new Error('the opponent never finished')
}

/** Plays one of my turns; `hooks` take screenshots on the way. */
async function playTurn(page, hooks = {}, attacks = 8) {
  let s = await waitForMyTurn(page)
  for (let i = 0; i < attacks && !s.over; i++) {
    const attack = bestAttack(s)
    if (!attack || attack.edge < 0) break
    await tap(page, attack.from)
    await hooks.target?.(page)
    await tap(page, attack.to)
    await page.waitForTimeout(300)
    await hooks.dice?.(page)
    await skipDice(page)
    s = await state(page)
  }
  if (s.over) return
  // The hook may go through the manoeuvre itself; it then returns true.
  if (!(await hooks.maneuver?.(page, s))) {
    await primary(page) // to manoeuvre
    await primary(page) // skip it
  }
  s = await state(page)
  if (s.over) return
  await hooks.reinforce?.(page, s)
  if (await page.locator('.auto-button:enabled').count()) await page.locator('.auto-button').click()
  await page.clock.runFor(60)
  await primary(page)
  if ((await state(page)).drawing) {
    await hooks.draw?.(page)
    await page.locator('.draw-card').first().click()
    await page.locator('.action-bar .primary').click()
    await settle(page, 80)
  }
}

async function finishMatch(page, hooks = {}) {
  for (let turn = 0; turn < 12; turn++) {
    if ((await state(page)).over) return
    await playTurn(page, hooks)
    const s = await waitForMyTurn(page)
    if (s.over) return
  }
  throw new Error('the match did not end')
}

const once = (name, extra) => {
  let done = false
  return async (page, ...rest) => {
    if (done || (await extra?.(page, ...rest)) === false) return
    done = true
    await shot(page, name)
  }
}

try {
  const phone = await open(390, 844)
  await waitForMyTurn(phone)
  await settle(phone)
  await shot(phone, '390-opening')

  await phone.locator('.overview-button').click()
  await settle(phone)
  await shot(phone, '390-overview')
  await phone.locator('.overview-button').click()
  await settle(phone)

  let maneuvered = false
  await finishMatch(phone, {
    target: once('390-target'),
    dice: once('390-dice'),
    maneuver: async (page) => {
      if (maneuvered) return false
      await page.locator('.action-bar .primary').click() // to manoeuvre
      await page.clock.runFor(60)
      const s = await state(page)
      for (const [id, cell] of Object.entries(s.cells)) {
        const to = cell.owner === '0' && cell.units > 1 && neighbours(id).find((n) => s.cells[n].owner === '0' && s.cells[n].units < s.cells[n].cap)
        if (!to) continue
        await tap(page, id)
        await tap(page, to)
        await settle(page, 100)
        await shot(page, '390-maneuver')
        maneuvered = true
        await primary(page)
        return true
      }
      await primary(page) // nothing to move: skip
      return true
    },
    reinforce: once('390-reinforce', async (page, s) => {
      const room = Object.entries(s.cells).filter(([, c]) => c.owner === '0' && c.units < c.cap)
      if (!room.length) return false
      await zoomHome(page)
      let target = room[0][0]
      for (const [id] of room) {
        if (await onScreen(page, id)) {
          target = id
          break
        }
      }
      await tap(page, target)
      await settle(page, 400)
    }),
    draw: once('390-draw'),
  })
  await settle(phone, 2000)
  await shot(phone, '390-result')

  await phone.locator('.result-overlay .primary').click()
  await settle(phone)
  const rematch = await phone.locator('.round strong').textContent()
  if ((await phone.locator('.result-overlay').count()) || rematch !== '1/10') problems.push(`rematch did not start a new match: ${rematch}`)

  const small = await open(360, 640)
  await waitForMyTurn(small)
  await settle(small)
  await shot(small, '360-opening')
  await playTurn(small, { target: once('360-target'), dice: once('360-dice'), reinforce: once('360-reinforce') })
  await finishMatch(small)
  await settle(small, 2000)
  await shot(small, '360-result')

  // Attacking once a turn keeps me behind on territories, which brings up the choice of cards.
  const slow = await open(390, 844)
  let drawn = false
  let played = false
  for (let turn = 0; turn < 10 && !(drawn && played); turn++) {
    const s = await waitForMyTurn(slow)
    if (s.over) break
    const card = slow.locator('.card-chip:not(.unusable):is([data-card=assault], [data-card=retreat], [data-card=mobilize])')
    if (!played && (await card.count())) {
      await card.first().click()
      await slow.locator('.card-play').click()
      await settle(slow, 80)
      await shot(slow, '390-card-played')
      played = true
    }
    await playTurn(
      slow,
      {
        draw: async (page) => {
          if (drawn) return
          await shot(page, '390-draw')
          drawn = true
        },
      },
      1,
    )
  }
  if (!drawn) problems.push('the card choice never came up')
  if (!played) console.log('note: no untargeted card was drawn in this match')

  const desktop = await open(1280, 800)
  await waitForMyTurn(desktop)
  await settle(desktop, 1200)
  await shot(desktop, '1280-opening')
} finally {
  await browser.close()
  await server.close()
}

if (problems.length) {
  console.error(problems.join('\n'))
  process.exitCode = 1
}
