// Phones in headless Chromium play each other through the built app served by `wrangler dev`.
// Run with `npm run e2e`. SHOTS=<dir> also saves screenshots.
import assert from 'node:assert/strict'
import { execSync, spawn } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createHmac } from 'node:crypto'
import { createServer as createHttpServer } from 'node:http'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Playwright is preinstalled globally; an ES module cannot import it by name.
const require = createRequire(join(execSync('npm root -g').toString().trim(), 'x.js'))
const { chromium } = require('playwright')

const root = fileURLToPath(new URL('..', import.meta.url))
const shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const state = mkdtempSync(join(tmpdir(), 'conquest-e2e-'))
const startedAt = Date.now()
const step = (name) => console.log(`${((Date.now() - startedAt) / 1000).toFixed(1).padStart(5)}s  ${name}`)

const port = await new Promise((resolve) => {
  const probe = createServer().listen(0, '127.0.0.1', () => {
    const { port } = probe.address()
    probe.close(() => resolve(port))
  })
})
const base = `http://127.0.0.1:${port}`

const BOT_TOKEN = '123456:e2e-token'
/** Stands in for api.telegram.org. */
let mainApp = false
const botCalls = []
const telegramApi = createHttpServer(async (request, response) => {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  const body = Buffer.concat(chunks)
  const method = request.url.replace(`/bot${BOT_TOKEN}/`, '')
  const type = request.headers['content-type'] ?? ''
  // A picture comes as a form, everything else as JSON.
  const sent = type.startsWith('multipart/') ? Object.fromEntries(await new Response(body, { headers: { 'content-type': type } }).formData()) : JSON.parse(body.toString() || '{}')
  if (method !== 'getMe') botCalls.push({ method, ...sent })
  const results = { getMe: { username: 'conquest_e2e_bot', has_main_web_app: mainApp }, sendMessage: { message_id: 100 + botCalls.length }, editMessageText: true, sendPhoto: true }
  response.setHeader('content-type', 'application/json')
  response.end(JSON.stringify(method in results ? { ok: true, result: results[method] } : { ok: false, error_code: 404 }))
})
await new Promise((resolve) => telegramApi.listen(0, '127.0.0.1', resolve))

/** Stands in for the server of Head Bash. */
const arena = { up: true, lobbies: [], cancelled: [], events: [], polls: 0 }
const arenaServer = createHttpServer(async (request, response) => {
  for await (const _ of request);
  const url = new URL(request.url, 'http://arena')
  const send = (status, body) => response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  if (!arena.up) return send(503, { error: { code: 'api_disabled' } })
  if (request.headers.authorization !== 'Bearer e2e-arena-key') return send(401, { error: { code: 'unauthorized' } })
  if (url.pathname === '/api/v1/lobbies') {
    const code = `ARN${'ABCDEFGH'[arena.lobbies.length]}2`
    arena.lobbies.push(code)
    return send(201, { code, status: 'waiting' })
  }
  const cancel = /^\/api\/v1\/lobbies\/(\w+)\/cancel$/.exec(url.pathname)
  if (cancel) {
    arena.cancelled.push(cancel[1])
    return send(200, {})
  }
  arena.polls++
  const events = arena.events.filter((e) => e.id > Number(url.searchParams.get('after')))
  send(200, { events, cursor: String(events.at(-1)?.id ?? url.searchParams.get('after')) })
})
await new Promise((resolve) => arenaServer.listen(0, '127.0.0.1', resolve))
const arenaEvent = (type, code, data) => arena.events.push({ id: arena.events.length + 1, type, code, data, at: new Date().toISOString(), meta: null })

let wrangler
let browser
let log = ''

async function startWrangler() {
  const args = ['dev', '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', '0', '--persist-to', state, '--var', `TELEGRAM_BOT_TOKEN:${BOT_TOKEN}`, '--var', `TELEGRAM_API:http://127.0.0.1:${telegramApi.address().port}`, '--var', 'HBA_API_KEY:e2e-arena-key', '--var', `HBA_URL:http://127.0.0.1:${arenaServer.address().port}`]
  // Its own process group, so that stopping it also stops workerd and nothing else.
  wrangler = spawn(join(root, 'node_modules/.bin/wrangler'), args, {
    cwd: root,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: 'true' },
  })
  wrangler.stdout.on('data', (d) => (log += d))
  wrangler.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 240; i++) {
    assert.equal(wrangler.exitCode, null, 'wrangler exited early')
    if (await fetch(`${base}/api/ping`).then((r) => r.status === 404, () => false)) return
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error('wrangler did not start')
}

/** The process group: wrangler and the workerd it started. */
async function stopWrangler() {
  if (!wrangler || wrangler.exitCode !== null || wrangler.signalCode !== null) return
  const gone = new Promise((resolve) => wrangler.once('exit', resolve))
  try {
    process.kill(-wrangler.pid, 'SIGKILL')
  } catch {
    return // Already gone.
  }
  await gone
}

const errors = []
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, locale: 'uk-UA', reducedMotion: 'reduce' }

async function phone(name, options = {}) {
  const context = await browser.newContext({ ...PHONE, baseURL: base, ...options })
  context.on('page', (page) => page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`)))
  return { context, page: await context.newPage() }
}

const shot = async (page, name) => {
  if (!shots) return
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: join(shots, `${name}.png`) })
}

const screen = (page, testid) => page.getByTestId(testid).waitFor()
const inMatch = (page) => page.locator('.match .counter').first().waitFor()
const isOver = async (page) => (await page.locator('.result-overlay').count()) > 0
const isActive = async (page, seat) => (await page.locator(`[data-testid=player-${seat}].active`).count()) > 0
const board = (page) =>
  page.$$eval('.match .counter', (all) => all.map((c) => `${c.dataset.id}:${c.dataset.owner}:${c.dataset.units}`).join(' '))
const seconds = async (page) => {
  const [m, s] = (await page.locator('.timer').innerText()).split(':').map(Number)
  return m * 60 + s
}
const until = async (what, check, seconds = 10) => {
  for (let i = 0; i < seconds * 20; i++) {
    if (await check()) return
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  throw new Error(`timed out waiting until ${what}`)
}

const attacks = [0, 0]

/** The view a match opens with: zoomed in at the capital. */
const zoomIn = async (page) => {
  const button = page.locator('.overview-button')
  if ((await button.getAttribute('aria-label')) === 'До столиці') await button.click()
  await page.waitForTimeout(100)
}

/** Makes the best available attack, if there is one. */
async function attack(page, seat) {
  const overview = page.locator('.overview-button')
  if ((await overview.getAttribute('aria-label')) === 'Уся мапа') await overview.click()
  const sources = await page.$$eval(`.counter[data-owner="${seat}"]`, (all) => all.filter((c) => Number(c.dataset.units) >= 2).map((c) => c.dataset.id))
  for (const id of sources) {
    const box = await page.locator(`.counter[data-id="${id}"]`).boundingBox()
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    const chances = await page.$$eval('.chance', (all) => all.map((c) => [Number(c.dataset.chance), c.dataset.id]))
    if (!chances.length) continue
    const [, target] = chances.sort((a, b) => b[0] - a[0])[0]
    await page.locator(`.chance[data-id="${target}"]`).click()
    attacks[seat]++
    // The roll is shown once the server has answered; a tap dismisses it.
    await page.locator('.dice-overlay').click()
    return
  }
}

async function takeTurn(page, seat, { fight = false } = {}) {
  if (fight) await attack(page, seat)
  const primary = page.locator('.action-bar .primary')
  // Long enough for the game to replace a socket that stopped answering, well within a turn.
  for (const end = Date.now() + 15_000; Date.now() < end; ) {
    if ((await isOver(page)) || !(await isActive(page, seat))) return
    const draw = page.locator('.draw-card')
    const picked = page.locator('.draw-card[aria-pressed=true]')
    const auto = page.locator('.auto-button:enabled')
    // A click can find its button gone because the server has just moved on: try again.
    const press = (target) => target.click({ timeout: 500 }).catch(() => {})
    if ((await draw.count()) && !(await picked.count())) await press(draw.first())
    else if (await auto.count()) await press(auto)
    else if (await primary.and(page.locator(':enabled')).count()) await press(primary)
    await page.waitForTimeout(60)
  }
  await page.screenshot({ path: join(process.env.SHOTS ?? tmpdir(), 'stuck.png') })
  throw new Error(`seat ${seat} could not finish a turn: ${await page.locator('.action-bar').innerText()}`)
}

/** Waits for whoever's turn it is and plays it. */
async function playTurn(pages, options) {
  let seat
  await until('somebody is to move', async () => {
    for (const s of [0, 1]) if ((await isActive(pages[s], s)) || (await isOver(pages[s]))) return (seat = s), true
    return false
  })
  if (await isOver(pages[seat])) return
  await takeTurn(pages[seat], seat, options)
  const other = 1 - seat
  await until('the turn passes on the other phone', async () => (await isActive(pages[other], other)) || (await isOver(pages[other])))
}

async function friendMatch() {
  const a = await phone('A')
  const b = await phone('B')
  await a.page.goto('/')
  await screen(a.page, 'home')
  await a.page.getByRole('button', { name: 'Усі ігри' }).click()
  assert.equal(await a.page.locator('[data-game=head-bash]').getAttribute('href'), 'https://shumykr.github.io/head-bash/')
  await a.page.locator('[data-game=conquest]').click()
  await screen(a.page, 'home')
  await shot(a.page, '01-home')
  await a.page.getByRole('button', { name: 'Грати з другом' }).click()
  await screen(a.page, 'map-picker')
  await shot(a.page, '02-map-picker')
  await a.page.locator('[data-map=ukraine]').click()
  await screen(a.page, 'lobby')
  const link = await a.page.getByTestId('invite-link').inputValue()
  assert.match(link, /\/r\/[A-Z2-9]{6}$/)
  await shot(a.page, '03-lobby')
  step('room created')

  const second = await a.context.newPage()
  await second.goto(link)
  await screen(second, 'lobby')
  await screen(a.page, 'replaced')
  await shot(a.page, '04-replaced')
  await a.page.getByRole('button', { name: 'Грати тут' }).click()
  await screen(a.page, 'lobby')
  await screen(second, 'replaced')
  await second.close()
  step('the creator’s second tab keeps the same seat')

  await b.page.goto(link)
  await screen(b.page, 'invitation')
  await shot(b.page, '05-invitation')
  await b.page.getByRole('button', { name: 'Приєднатися' }).click()
  await inMatch(a.page)
  await inMatch(b.page)
  const c = await phone('C')
  await c.page.goto(link)
  await screen(c.page, 'full')
  await shot(c.page, '06-full')
  await c.context.close()
  step('both joined, a third is turned away')

  const pages = [a.page, b.page]
  // The first hint is on whichever phone moves first.
  const mover = pages[(await isActive(a.page, 0)) ? 0 : 1]
  await mover.locator('.tutorial[data-step=select] button').click()
  assert.equal(await mover.locator('.tutorial[data-step=select]').count(), 0, 'a dismissed hint stays away')

  for (let i = 0; i < 4; i++) await playTurn(pages, { fight: true })
  await until('A is to move', async () => {
    if (await isActive(a.page, 0)) return true
    await playTurn(pages, { fight: true })
    return false
  })
  await until('the phones agree', async () => (await board(a.page)) === (await board(b.page)))
  assert.ok(Math.abs((await seconds(a.page)) - (await seconds(b.page))) <= 2, 'the clocks agree')
  await zoomIn(a.page)
  await zoomIn(b.page)
  await shot(a.page, '07-match-A')
  await shot(b.page, '07-match-B')
  step('played a few turns')

  await a.page.locator('.emote-button').click()
  await shot(a.page, '08-emote-picker')
  await a.page.locator('.emote-picker [data-emote=laugh]').click()
  await b.page.locator('.emote-bubble[data-emote=laugh]').waitFor()
  await shot(b.page, '09-emote')
  await b.page.locator('.emote-bubble').waitFor({ state: 'detached' })
  step('emote shown and gone')

  await until('B has nothing left to show', async () => !(await b.page.locator('.dice-overlay').count()))
  await b.context.setOffline(true)
  await b.page.locator('.banner').waitFor()
  await shot(b.page, '10-reconnecting')
  await shot(a.page, '10-opponent-offline')
  const before = await board(b.page)
  await takeTurn(a.page, 0, { fight: true })
  assert.equal(await board(b.page), before, 'nothing reaches a phone that is offline')
  await b.context.setOffline(false)
  await b.page.locator('.banner').waitFor({ state: 'detached' })
  await until('B catches up', async () => (await isActive(b.page, 1)) && (await board(a.page)) === (await board(b.page)))
  assert.ok(Math.abs((await seconds(a.page)) - (await seconds(b.page))) <= 2, 'the clocks agree after the return')
  step('B went offline and came back')

  const kept = await board(a.page)
  await a.page.reload()
  await inMatch(a.page)
  assert.equal(await board(a.page), kept, 'a reload returns into the match')
  await a.page.goto('/')
  await shot(a.page, '11-home-resume')
  await a.page.locator('.resume').click()
  await inMatch(a.page)
  await a.page.locator('.menu-button').click()
  await shot(a.page, '12-menu')
  await a.page.getByTestId('menu-leave').click()
  await shot(a.page, '13-leave-warning')
  await a.page.getByRole('button', { name: 'Грати далі' }).click()
  step('reload, resume and menu')

  for (let i = 0; i < 24 && !(await isOver(a.page)); i++) await playTurn(pages, { fight: i < 2 })
  await a.page.locator('.result-overlay').waitFor()
  await b.page.locator('.result-overlay').waitFor()
  const titles = [await a.page.locator('#result-title').innerText(), await b.page.locator('#result-title').innerText()].sort()
  assert.ok(['Перемога!|Поразка', 'Нічия|Нічия'].includes(titles.join('|')), `results: ${titles}`)
  const own = await a.page.locator('.scores tbody tr').nth(2).locator('td').first().innerText()
  assert.equal(Number(own.split('/')[1]), attacks[0], 'attacks are counted across the reload')
  await shot(a.page, '14-result-A')
  await shot(b.page, '14-result-B')
  step('played to the end')

  await a.page.locator('.result-overlay .primary').click()
  await b.page.getByText('Суперник хоче реванш!').waitFor()
  await shot(a.page, '15-rematch-sent')
  await shot(b.page, '15-rematch-asked')
  await b.page.locator('.result-overlay .primary').click()
  await until('the rematch starts', async () => !(await isOver(a.page)) && !(await isOver(b.page)))
  assert.match(await a.page.locator('.round strong').innerText(), /^1\//)
  step('rematch')

  await a.page.locator('.menu-button').click()
  await a.page.getByTestId('menu-resign').click()
  await a.page.getByTestId('menu-confirm').click()
  await b.page.getByText('Суперник здався').waitFor()
  await a.page.getByText('Ви здалися').waitFor()
  await a.page.getByRole('button', { name: 'На головну' }).click()
  await screen(a.page, 'home')
  assert.equal(await a.page.locator('.resume').count(), 0)
  step('resignation')
  await a.context.close()
  await b.context.close()
}

/** A staged match against the bot: the server cannot be told which cards to deal. */
async function cards() {
  const g = await phone('G')
  await g.page.goto('/bot?seed=5&first=0&hand=sabotage,fortify')
  await inMatch(g.page)
  const counter = (id) => g.page.locator(`.match .counter[data-id="${id}"]`)
  const tap = async (id) => {
    const box = await counter(id).boundingBox()
    await g.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  }
  await g.page.locator('.overview-button').click()
  await g.page.locator('.card-chip[data-card=sabotage]').click()
  await shot(g.page, '22-card')
  await g.page.locator('.card-play').click()
  await g.page.locator('.aim-banner').waitFor()
  const victim = await g.page.locator('.match .counter[data-owner="1"]').first().getAttribute('data-id')
  const units = Number(await counter(victim).getAttribute('data-units'))
  await shot(g.page, '23-aim')
  await tap(victim)
  await until('the sabotage lands', async () => Number(await counter(victim).getAttribute('data-units')) === units - 1)
  assert.equal(await g.page.locator('.aim-banner').count(), 0)
  assert.equal(await g.page.locator('.card-chip').count(), 1, 'the card is spent')
  await g.page.locator('.card-chip[data-card=fortify]').click()
  assert.ok(await g.page.locator('.card-play').isDisabled(), 'one card a turn')
  step('played a targeted card')
  await g.context.close()
}

async function queue() {
  const d = await phone('D')
  const e = await phone('E')
  await d.page.goto('/')
  await d.page.getByRole('button', { name: 'Швидка гра' }).click()
  await shot(d.page, '16-quick-picker')
  await d.page.locator('[data-map=any]').click()
  await screen(d.page, 'queue')
  await shot(d.page, '17-queue')
  await e.page.goto('/queue?map=ukraine')
  await inMatch(d.page)
  await inMatch(e.page)
  step('quick match pairs two players')
  await d.context.close()
  await e.context.close()

  const f = await phone('F')
  await f.page.clock.install()
  await f.page.goto('/queue?map=any')
  await screen(f.page, 'queue')
  await f.page.clock.runFor(21_000)
  await screen(f.page, 'bot-offer')
  await shot(f.page, '18-bot-offer')
  await f.page.getByTestId('bot-offer').getByRole('button').click()
  await inMatch(f.page)
  assert.match(f.page.url(), /\/bot\?map=/)
  step('bot offered after 20 s')

  // A partner that is matched and never turns up.
  const ghost = new WebSocket(`ws://127.0.0.1:${port}/api/queue/ws?map=any`)
  await new Promise((resolve) => (ghost.onopen = resolve))
  ghost.send(JSON.stringify({ token: 'ghost-token-123' }))
  await f.page.goto('/queue?map=any')
  await screen(f.page, 'lobby')
  await shot(f.page, '19-waiting-opponent')
  await f.page.clock.runFor(16_000)
  await shot(f.page, '20-no-show')
  await f.page.getByRole('button', { name: 'Шукати знову' }).click()
  await screen(f.page, 'queue')
  step('searching again when the opponent never shows up')

  await f.page.goto('/r/ZZZZZZ')
  await screen(f.page, 'not-found')
  await shot(f.page, '21-not-found')
  await f.context.close()
}

/** Opens the game as Telegram does, with a stand-in for its script. */
async function telegramPhone(name, user, startParam, path = '/') {
  const p = await phone(name)
  await p.page.route('https://t.me/i/**', (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><rect width="9" height="9" fill="#d33"/></svg>' }))
  await p.page.route('https://telegram.org/js/**', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `
        const params = new URLSearchParams(location.hash.slice(1))
        const kept = params.get('tgWebAppData') ?? sessionStorage.getItem('sdk') ?? ''
        sessionStorage.setItem('sdk', kept)
        const data = new URLSearchParams(kept)
        const calls = (window.calls = [])
        const log = (name) => (...args) => void calls.push([name, ...args])
        const back = { onClick: (f) => (window.pressBack = f), show: log('back'), hide: log('noBack') }
        window.Telegram = { WebApp: new Proxy({
          initData: kept, platform: 'android', BackButton: back, isVersionAtLeast: () => true,
          initDataUnsafe: { start_param: data.get('start_param') ?? undefined, user: JSON.parse(data.get('user')) },
        }, { get: (t, k) => t[k] ?? log(k) }) }
        const css = document.documentElement.style
        css.setProperty('--tg-safe-area-inset-top', '24px')
        css.setProperty('--tg-content-safe-area-inset-top', '46px')`,
    }),
  )
  const fields = { auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify(user), ...(startParam ? { start_param: startParam } : {}) }
  const text = Object.keys(fields).sort().map((k) => `${k}=${fields[k]}`).join('\n')
  const key = createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest()
  const data = new URLSearchParams({ ...fields, hash: createHmac('sha256', key).update(text).digest('hex') })
  await p.page.goto(`${path}#tgWebAppData=${encodeURIComponent(data)}&tgWebAppVersion=9.0&tgWebAppPlatform=android`)
  return { ...p, calls: () => p.page.evaluate(() => window.calls) }
}

async function telegram() {
  const refused = await fetch(`${base}/api/telegram/webhook`, { method: 'POST', body: '{}' })
  assert.equal(refused.status, 403)
  const secret = createHmac('sha256', BOT_TOKEN).update('conquest-webhook').digest('hex')
  const hook = async (update) => (await fetch(`${base}/api/telegram/webhook`, { method: 'POST', body: JSON.stringify(update), headers: { 'x-telegram-bot-api-secret-token': secret } })).json()
  const start = (id) => hook({ message: { chat: { id, type: 'private' }, text: '/start' } })
  const reply = await start(1)
  assert.equal(reply.reply_markup.inline_keyboard[0][0].web_app.url, `${base}/conquest`)
  step('the bot answers Telegram and nobody else')

  mainApp = true
  const a = await telegramPhone('TA', { id: 11, first_name: 'Оля' })
  await screen(a.page, 'games')
  assert.ok((await a.page.locator('.games-top h1').boundingBox()).y >= 70, 'clear of the buttons of Telegram')
  await shot(a.page, '27-telegram-games')
  await a.page.locator('[data-game=head-bash]').click()
  await until('Head Bash opens as a Mini App', async () => (await a.calls()).some(([name, url]) => name === 'openTelegramLink' && url === 'https://t.me/conquest_e2e_bot/arena'))
  await a.page.locator('[data-game=conquest]').click()
  await screen(a.page, 'home')
  await a.page.evaluate(() => window.pressBack())
  await screen(a.page, 'games')
  await a.page.locator('[data-game=conquest]').click()
  await screen(a.page, 'home')
  assert.equal(await a.page.locator('.profile-chip span').innerText(), 'Оля')
  assert.ok((await a.page.locator('.home-top').boundingBox()).y >= 70, 'clear of the buttons of Telegram')
  await shot(a.page, '27-telegram-home')
  await a.page.getByRole('button', { name: 'Грати з другом' }).click()
  await a.page.locator('[data-map=ukraine]').click()
  await screen(a.page, 'lobby')
  await until('the invitation leads into Telegram', async () => (await a.page.getByTestId('invite-link').inputValue()).startsWith('https://t.me/'))
  const link = await a.page.getByTestId('invite-link').inputValue()
  const code = /^https:\/\/t\.me\/conquest_e2e_bot\?startapp=([A-Z2-9]{6})$/.exec(link)[1]
  await a.page.getByRole('button', { name: 'Поділитися посиланням' }).click()
  const shared = (await a.calls()).findLast(([name]) => name === 'openTelegramLink')[1]
  assert.equal(new URL(shared).searchParams.get('url'), link)
  await shot(a.page, '28-telegram-lobby')

  const b = await telegramPhone('TB', { id: 12, first_name: 'Ігор' }, code)
  // The button in the chat was the one tap: no menu, no name, no "join".
  await inMatch(a.page)
  await inMatch(b.page)
  await shot(a.page, '30-telegram-match')
  const names = (await b.calls()).map(([name]) => name)
  for (const name of ['ready', 'expand', 'requestFullscreen', 'disableVerticalSwipes', 'enableClosingConfirmation', 'back', 'requestWriteAccess']) assert.ok(names.includes(name), name)
  await b.page.evaluate(() => window.pressBack())
  await b.page.getByTestId('menu-resign').waitFor()
  await b.page.reload()
  await inMatch(b.page)
  assert.ok(await b.page.evaluate(() => document.documentElement.classList.contains('telegram')), 'still a Mini App after a reload')
  step('two players in Telegram: names, one-tap entry, match, back button, reload')
  await resign(b.page)
  await until('the match is over', () => isOver(a.page))
  await a.context.close()
  await b.context.close()
  await calls(start, hook)
  await headBash(start, hook)
  await phoneCalls(start, hook)
  await submarineCalls(start, hook)
  await bearCalls(start, hook)
}

/** Olya (11) meets Petro (13) in Head Bash, then calls him by one tap. */
async function headBash(start, hook) {
  const press = (id, data) => hook({ callback_query: { id: 'q', from: { id }, data, message: { message_id: 1 } } })
  const messagesTo = (id, since = 0) => botCalls.slice(since).filter((c) => c.method === 'sendMessage' && c.chat_id === id)
  const said = (id) => botCalls.findLast((c) => c.chat_id === id).text
  const olya = { slot: 0, name: 'Оля', tgUserId: 11 }
  const petro = { slot: 1, name: 'Петро', tgUserId: 13 }
  const match = (code, winner) => {
    arenaEvent('match.started', code, { players: [olya, petro] })
    arenaEvent('match.finished', code, { winner, scores: [2, 5], reason: 'score', players: [olya, petro] })
  }
  await start(13)

  await press(11, 'hbnew')
  const [first] = arena.lobbies
  assert.match(messagesTo(11).at(-1).reply_markup.inline_keyboard[0][0].url, new RegExp(`^https://t.me/share/url.*arena.*l_${first}`))
  match(first, petro)
  await until('the result of the first match', () => /перемога — Петро/.test(said(11)))
  arenaEvent('lobby.closed', first, { reason: 'empty' })

  const { headBash: button, conquest } = await friendButtons(start, hook, 11, 'Петро')
  let since = botCalls.length
  await Promise.all([press(11, button.callback_data), press(11, button.callback_data)])
  assert.equal(arena.lobbies.length, 2, 'one lobby for a double tap')
  assert.equal(messagesTo(13, since).length, 1)
  const [enter, notNow] = messagesTo(13, since)[0].reply_markup.inline_keyboard[0]
  assert.equal(enter.web_app.url, `https://shumykr.github.io/head-bash/?room=${arena.lobbies[1]}`)
  await press(13, notNow.callback_data)
  assert.match(said(13), /відхилено/)
  assert.match(said(11), /Петро: зараз не можу/)

  since = botCalls.length
  await press(11, button.callback_data)
  assert.equal(messagesTo(13, since).length, 1)
  const [, , third] = arena.lobbies
  match(third, olya)
  await until('both see the result', () => [11, 13].every((id) => /перемога — Оля/.test(said(id))))
  arenaEvent('lobby.closed', third, { reason: 'empty' })
  await new Promise((resolve) => setTimeout(resolve, 6000))
  const { polls } = arena
  await new Promise((resolve) => setTimeout(resolve, 6000))
  assert.equal(arena.polls, polls, 'nothing is asked when no lobby is open')

  // One invitation per friend: a call to Conquest takes the place of the one to Head Bash.
  await press(11, button.callback_data)
  const fourth = arena.lobbies[3]
  arena.up = false
  assert.equal((await press(11, 'hbnew')).text, 'Head Bash зараз недоступний')
  arena.up = true
  const a = await telegramPhone('TA3', { id: 11, first_name: 'Оля' }, undefined, conquest.web_app.url.replace(base, ''))
  await screen(a.page, 'lobby')
  await until('the lobby of Head Bash is cancelled', () => arena.cancelled.includes(fourth))
  assert.match(messagesTo(13).at(-1).text, /кличе в Conquest/)
  await a.context.close()
  step('Head Bash: link, friendship, one-tap call, refusal, results, silence afterwards, no answer')
}

/** The buttons for a friend: /start, then the friend. */
async function friendButtons(start, hook, id, nick) {
  const friend = (await start(id)).reply_markup.inline_keyboard.flat().find((b) => b.text === `👤 ${nick}`)
  assert.ok(friend, `${nick} is in the menu`)
  await hook({ callback_query: { id: 'q', from: { id }, data: friend.callback_data, message: { message_id: 1 } } })
  const { text, reply_markup } = botCalls.at(-1)
  assert.equal(text, `👤 ${nick}: у що граємо?`)
  const [conquest, headBash] = reply_markup.inline_keyboard.flat()
  return { conquest, headBash }
}

/** Friends of the broken phone: they become friends by playing, then one calls the other. */
async function phoneCalls(start, hook) {
  const last = (method) => botCalls.findLast((c) => c.method === method)
  await start(21)
  await start(22)
  const a = await telegramPhone('PTA', { id: 21, first_name: 'Катя' }, undefined, '/phone')
  const create = async () => {
    await screen(a.page, 'phone-start')
    await a.page.locator('.screen-footer .primary').click()
    await screen(a.page, 'phone-lobby')
    // The plain link comes first; the one into Telegram, once the bot's name is known.
    let code
    await until('the invitation leads into Telegram', async () => (code = /startapp=p_([A-Z0-9]{6})$/.exec(await a.page.getByTestId('invite-link').inputValue())?.[1]))
    return code
  }
  const code = await create()
  const b = await telegramPhone('PTB', { id: 22, first_name: 'Юрко' }, `p_${code}`)
  await screen(b.page, 'phone-lobby')
  await a.page.locator('.screen-footer .primary:not(:disabled)').click()
  const pages = [a.page, b.page]
  for (let n = 1; n <= 6; n++) {
    await atStep(pages, n)
    for (const page of pages) {
      if (n % 2 === 0) await page.getByTestId('phone-text').fill('здогадка')
      await ready(page)
    }
  }
  await screen(a.page, 'phone-reveal')
  await b.context.close()
  assert.equal(await a.page.getByTestId('phone-export').count(), 0, 'not before the chain is whole')
  for (let i = 0; i < 2; i++) await a.page.getByTestId('phone-next').click()
  await a.page.getByTestId('phone-export').click()
  await until('the bot sends the picture', () => botCalls.some((x) => x.method === 'sendPhoto'))
  assert.equal(last('sendPhoto').chat_id, '21')
  assert.ok(last('sendPhoto').photo.size > 1000)
  await until('the player is told where it is', async () => /у чат/.test(await a.page.getByTestId('export-news').innerText().catch(() => '')))

  await a.page.locator('.screen-bar button').click()
  await screen(a.page, 'games')
  await a.page.locator('[data-game=phone]').click()
  const second = await create()
  const sent = botCalls.length
  await a.page.locator('.friend', { hasText: 'Юрко' }).click()
  const news = () => a.page.getByTestId('call-news').innerText().catch(() => '')
  await until('the inviter is told', async () => /Юрко: запрошення надіслано/.test(await news()))
  const invitation = botCalls.slice(sent).find((c) => c.method === 'sendMessage')
  assert.equal(invitation.chat_id, 22)
  assert.equal(invitation.text, '📞 Катя кличе в Зламаний телефон')
  const [enter, notNow] = invitation.reply_markup.inline_keyboard[0]
  assert.equal(enter.web_app.url, `${base}/phone/r/${second}`)
  await hook({ callback_query: { id: 'q', from: { id: 22 }, data: notNow.callback_data, message: { message_id: 1 } } })
  await until('the refusal is shown', async () => /Юрко зараз не може/.test(await news()))
  assert.match(last('editMessageText').text, /відхилено/)
  await a.context.close()

  // From the menu of the bot: friend, then the game, and one tap for both.
  const menu = await start(21)
  const friend = menu.reply_markup.inline_keyboard.flat().find((x) => x.text === '👤 Юрко')
  await hook({ callback_query: { id: 'q', from: { id: 21 }, data: friend.callback_data, message: { message_id: 1 } } })
  const game = last('editMessageText').reply_markup.inline_keyboard.flat().find((x) => x.text === '📞 Зламаний телефон')
  const before = botCalls.length
  const c = await telegramPhone('PTC', { id: 21, first_name: 'Катя' }, undefined, game.web_app.url.replace(base, ''))
  await screen(c.page, 'phone-lobby')
  await until('the friend is written to', () => botCalls.slice(before).some((x) => x.method === 'sendMessage' && x.chat_id === 22))
  const call = botCalls.slice(before).find((x) => x.method === 'sendMessage')
  const d = await telegramPhone('PTD', { id: 22, first_name: 'Юрко' }, undefined, call.reply_markup.inline_keyboard[0][0].web_app.url.replace(base, ''))
  await screen(d.page, 'phone-lobby')
  await until('both are in', async () => (await c.page.locator('.phone-player').count()) === 2)
  await c.context.close()
  await d.context.close()
  step('broken phone in Telegram: friends by playing, a call, a refusal, the menu of the bot')
}

async function resign(page) {
  await page.locator('.menu-button').click()
  await page.getByTestId('menu-resign').click()
  await page.getByRole('button', { name: 'Так, здаюся' }).click()
}

/** Olya (11) and Ihor (12) have played: now the bot carries their invitations. */
async function calls(start, hook) {
  const pathOf = (button) => button.web_app.url.replace(base, '')
  const last = (method) => botCalls.findLast((c) => c.method === method)
  await start(12)
  assert.ok(!JSON.stringify((await start(11)).reply_markup).includes('12"'), 'no Telegram id in the buttons')
  const { conquest: friend } = await friendButtons(start, hook, 11, 'Ігор')

  // One tap in the chat with the bot: Olya is in the room, Ihor has a message.
  const a = await telegramPhone('TA2', { id: 11, first_name: 'Оля' }, undefined, pathOf(friend))
  await screen(a.page, 'lobby')
  await until('the inviter is told', async () => /Ігор: запрошення надіслано/.test(await a.page.getByTestId('call-news').innerText()))
  const invitation = last('sendMessage')
  assert.equal(invitation.chat_id, 12)
  assert.match(invitation.text, /Оля кличе/)
  const [enter, notNow] = invitation.reply_markup.inline_keyboard[0]
  await shot(a.page, '31-telegram-called')

  await hook({ callback_query: { id: 'q1', from: { id: 12 }, data: notNow.callback_data, message: { message_id: 1 } } })
  await until('the refusal is shown', async () => /Ігор зараз не може/.test(await a.page.getByTestId('call-news').innerText()))
  assert.match(last('editMessageText').text, /відхилено/)

  // Another try, from the lobby this time, into the same room.
  await a.page.locator('.friend').click()
  await until('the second message', () => last('sendMessage') !== invitation)
  await until('the refusal is gone', async () => /надіслано/.test(await a.page.getByTestId('call-news').innerText()))
  const again = last('sendMessage').reply_markup.inline_keyboard[0][0]
  assert.equal(again.web_app.url, enter.web_app.url)
  const b = await telegramPhone('TB2', { id: 12, first_name: 'Ігор' }, undefined, pathOf(again))
  await inMatch(b.page)
  await inMatch(a.page)
  await until('the message follows the match', () => /триває/.test(last('editMessageText').text))
  await resign(a.page)
  await until('the result is in the message', () => /перемога — Ігор/.test(last('editMessageText').text))
  await a.context.close()

  // Home offers the friend too, also on a small phone.
  await b.page.goto('/')
  await screen(b.page, 'home')
  await b.page.locator('.friend').waitFor()
  await shot(b.page, '32-telegram-friends')
  await b.page.setViewportSize({ width: 360, height: 640 })
  const box = await b.page.locator('.friend').boundingBox()
  assert.ok(box.height >= 44 && box.y + box.height <= 640, 'friends fit a small phone')
  await shot(b.page, '33-telegram-friends-small')

  // A game made for one friend and cancelled: the message no longer leads anywhere.
  await b.page.locator('.friend').click()
  await screen(b.page, 'lobby')
  await b.page.getByRole('button', { name: 'Скасувати' }).click()
  await screen(b.page, 'home')
  await until('the cancelled call is withdrawn', () => last('editMessageText').chat_id === 11 && /неактуальне/.test(last('editMessageText').text))
  assert.equal((await fetch(`${base}/api/friends`, { method: 'POST', body: '{"tg":"user=1&hash=2"}' })).status, 401)
  await b.context.close()
  step('friends in Telegram: one-tap call, refusal, second call, one-tap entry, result')
}

/** What a phone needs to install the game, and a messenger to preview an invitation. */
async function install() {
  for (const path of ['/', '/r/ABC234']) {
    const html = await (await fetch(`${base}${path}`)).text()
    assert.ok(html.includes(`property="og:image" content="${base}/og.png"`), `${path}: absolute preview image`)
    assert.ok(html.includes('property="og:title"') && html.includes('property="og:description"'), `${path}: preview text`)
  }
  const manifest = await (await fetch(`${base}/manifest.webmanifest`)).json()
  assert.equal(manifest.display, 'standalone')
  assert.deepEqual(manifest.icons.map((i) => `${i.sizes} ${i.purpose ?? 'any'}`), ['192x192 any', '512x512 any', '512x512 maskable'])
  for (const src of [...manifest.icons.map((i) => i.src), '/og.png', '/icons/apple-touch-icon.png', '/icons/icon.svg']) {
    const found = await fetch(`${base}${src}`)
    assert.match(found.headers.get('content-type') ?? '', /^image\//, src)
  }
  step('manifest, icons and link preview')
}

/** After one visit the game opens with no server at all. Stops the server, so it runs last. */
/** The crowd against the computer: errands, a mistake, the end with everybody's lines. */
async function crowd() {
  const a = await phone('Crowd', { viewport: { width: 360, height: 640 } })
  await a.page.goto('/crowd?seed=3&seconds=28')
  await screen(a.page, 'crowd-start')
  await a.page.waitForTimeout(800)
  await shot(a.page, '70-crowd-start')
  await a.page.getByTestId('crowd-solo').click()
  await a.page.getByTestId('crowd-day').click()
  await screen(a.page, 'crowd-play')
  const look = a.page.getByTestId('crowd-look')
  await look.waitFor()
  assert.equal(await a.page.getByTestId('crowd-errands').locator('li').count(), 4)
  for (const box of [await look.boundingBox(), await a.page.locator('.crowd-mute').boundingBox()]) assert.ok(box.height >= 44 && box.x + box.width <= 360 && box.y + box.height <= 640, 'the buttons fit a finger and the screen')
  await a.page.mouse.click(180, 330)
  await shot(a.page, '71-crowd-play')
  // Points at everybody near until somebody is in the ring.
  await look.click()
  const { width, height } = await a.page.getByTestId('crowd-canvas').boundingBox()
  await until('somebody is under suspicion', async () => {
    for (let y = 90; y < height - 20; y += 45)
      for (let x = 40; x < width - 20; x += 45) {
        await a.page.mouse.click(x, y)
        if (/Викрити/.test(await look.innerText())) return true
      }
    return false
  })
  await shot(a.page, '72-crowd-pick')
  await a.page.getByTestId('crowd-over').waitFor({ timeout: 60_000 })
  assert.equal(await a.page.getByTestId('crowd-results').locator('li').count(), 4)
  assert.match(await a.page.getByTestId('crowd-results').innerText(), /Ви[\s\S]*з 4 справ/)
  await a.page.waitForTimeout(900)
  await shot(a.page, '73-crowd-over')
  const box = await a.page.getByTestId('crowd-again').boundingBox()
  assert.ok(box.y + box.height <= 640, 'the buttons are on a small screen')
  await a.page.getByTestId('crowd-again').click()
  await screen(a.page, 'crowd-play')
  await a.context.close()
  step('the crowd: a round against the computer')
}

/** Three friends play a round: one is exposed and rings, one vanishes and comes back, and the host begins the next.
 * Three fairs in 3D at once are slow without a graphics card, so the screens have few dots. */
async function crowdFriends() {
  const phones = await Promise.all(['Crowd A', 'Crowd B', 'Crowd C'].map((name) => phone(name, { viewport: { width: 360, height: 640 }, deviceScaleFactor: 1 })))
  const [a, b, c] = phones
  // Nobody can be told from a guest, not even by this test: it asks each phone which guest is its own.
  const wires = phones.map(() => ({ server: null, view: null }))
  await Promise.all(phones.map(({ page }, i) => page.routeWebSocket('**/api/crowd/rooms/*/ws', (ws) => {
    const wire = wires[i]
    wire.server = ws.connectToServer()
    wire.server.onMessage((data) => {
      const msg = JSON.parse(data)
      if (msg.t === 'fair') wire.view = msg.view
      if (msg.t === 'news') {
        for (const [n, guest] of msg.news.guests ?? []) wire.view.guests[n] = guest
        Object.assign(wire.view, { ...msg.news, guests: wire.view.guests })
      }
      ws.send(data)
    })
  })))
  const tell = (i, msg) => wires[i].server.send(JSON.stringify(msg))
  const guest = (i) => wires[i].view.guests[wires[i].view.me.guest]
  await a.page.goto('/crowd')
  await a.page.getByTestId('crowd-create').click()
  await screen(a.page, 'crowd-lobby')
  const link = await a.page.getByTestId('crowd-link').inputValue()
  await Promise.all([b, c].map(async ({ page }) => {
    await page.goto(link, { waitUntil: 'commit' })
    await page.getByTestId('crowd-join').click()
    await screen(page, 'crowd-lobby')
  }))
  await until('all are in the lobby', async () => (await a.page.locator('.crowd-list li').count()) === 3)
  // One place is left for the computer; without it the round is shorter.
  assert.equal(await a.page.getByTestId('crowd-bots').innerText(), '1')
  await shot(a.page, '74-crowd-lobby')
  await a.page.getByRole('button', { name: 'Менше' }).click()
  await until('there are no rivals of the computer', async () => (await a.page.getByTestId('crowd-bots').innerText()) === '0')
  await a.page.getByTestId('crowd-begin').click()
  for (const { page } of phones) await screen(page, 'crowd-play')
  await until('everybody knows their guest', () => wires.every((w) => w.view))
  assert.equal(new Set(wires.map((w) => w.view.me.guest)).size, 3)

  // What is said stays for three seconds, and a slow machine may look too late: so it is written down.
  await a.page.evaluate(() => {
    const said = (window.said = [])
    new MutationObserver(() => said.push(document.querySelector('.crowd-say')?.textContent)).observe(document.querySelector('.crowd-say'), { childList: true, subtree: true, characterData: true })
  })
  const read = (text) => a.page.evaluate((text) => window.said.some((s) => s?.includes(text)), text)

  // C is gone, and nobody hears of it; the round is there when they come back.
  await c.page.goto('about:blank')
  const expose = async (prey, name) => {
    await until(`${name} is exposed`, async () => {
      const way = guest(prey).leg.way
      tell(0, { t: 'go', to: way[way.length - 1], run: true })
      tell(0, { t: 'expose', guest: wires[prey].view.me.guest })
      await a.page.waitForTimeout(250)
      return wires[prey].view.me.end === 'out' // friends come in any order, so the seat is not known
    }, 40)
  }
  await expose(1, 'B')
  await b.page.getByTestId('crowd-out').waitFor()
  await until('A reads who it was', () => read('Викрито'))
  await shot(b.page, '75-crowd-ghost')
  await a.page.evaluate(() => (window.said.length = 0))
  // One may ring after a rest by the clock of the fair, which falls behind on a slow machine.
  await until('the false bell sounds as every other', () => {
    const { t, me } = wires[1].view
    if (t >= me.rest) tell(1, { t: 'ring', place: 'well' })
    return read('Дзвоник біля фонтана')
  }, 40)
  assert.equal(await b.page.getByTestId('crowd-canvas').count(), 1)
  await c.page.goBack({ waitUntil: 'commit' })
  await screen(c.page, 'crowd-play')
  await until('C has the fair again', () => wires[2].view && wires[2].view.t >= wires[0].view.t - 1)
  await shot(c.page, '76-crowd-back')
  await expose(2, 'C')
  for (const { page } of phones) await page.getByTestId('crowd-pause').waitFor({ timeout: 45_000 })
  assert.match(await b.page.getByTestId('crowd-results').innerText(), /фальшивих дзвоників: 1/)
  await a.page.waitForTimeout(3500)
  await shot(a.page, '77-crowd-pause')
  await a.page.getByTestId('crowd-fold').click()
  await a.page.getByTestId('crowd-next').waitFor({ state: 'detached' })
  await shot(a.page, '78-crowd-traces')
  await a.page.getByTestId('crowd-fold').click()
  const next = await a.page.getByTestId('crowd-next').boundingBox()
  assert.ok(next.y + next.height <= 640 && next.height >= 44, 'the button is on a small screen')
  await a.page.getByTestId('crowd-next').click()
  for (const { page } of phones) await screen(page, 'crowd-play')
  await until('the second round is announced', () => read('Раунд 2 з 3'))
  for (const { context } of phones) await context.close()
  step('the crowd: three friends, one is exposed and rings, one comes back, the next round')
}

/** An evening alone in the broken kitchen. The camera stands, so the places are known. */
async function kitchen() {
  const { context, page } = await phone('Kitchen', { viewport: { width: 360, height: 640 } })
  // A slow machine draws too few frames for a shift of 15 seconds.
  await page.goto('/kitchen?seed=5&seconds=60')
  await screen(page, 'kitchen-start')
  await shot(page, '90-kitchen-start')
  assert.ok((await page.getByTestId('kitchen-alone').boundingBox()).height >= 44)
  await page.getByTestId('kitchen-alone').click()
  await screen(page, 'kitchen-brief')
  await shot(page, '91-kitchen-order')
  await page.getByTestId('kitchen-go').click()
  await screen(page, 'kitchen-shift')
  const [board, pot, knob, jug] = [[85, 372], [102, 205], [102, 315], [200, 362]]
  const hint = (word) => until(`the hint tells of ${word}`, async () => (await page.getByTestId('kitchen-hint').innerText()).includes(word))
  const pull = async (from, to) => {
    await page.mouse.move(...from)
    await page.mouse.down()
    await page.mouse.move(...to, { steps: 3 })
  }
  await hint('Тягніть продукт')
  await pull([35, 445], board)
  await page.mouse.up()
  await hint('Проведіть')
  await pull([50, 372], [120, 372])
  for (const x of [45, 125]) await page.mouse.move(x, 372, { steps: 3 })
  await page.mouse.up()
  await hint('Нарізано')
  await pull(board, pot)
  await page.mouse.up()
  await hint('глечик')
  await pull(jug, pot)
  await hint('вогонь')
  await page.mouse.up()
  await page.mouse.click(...knob)
  await until('the fire is on, and there is no more to teach', async () => !(await page.getByTestId('kitchen-hint').innerText()))
  await shot(page, '92-kitchen-shift')
  await page.getByTestId('kitchen-ready').click()
  await screen(page, 'kitchen-leave')
  await page.locator('.kit-signs button').first().click()
  await page.getByTestId('kitchen-next').click()
  // What the cook before has left on the board.
  const binned = async () => {
    await pull(board, [180, 590])
    await page.mouse.up()
  }
  for (const last of [false, true]) {
    await page.getByTestId('kitchen-go').click()
    await screen(page, 'kitchen-shift')
    await page.getByTestId('kitchen-book').click()
    assert.equal(await page.locator('.kit-pages > li').count(), 22)
    if (!last) await shot(page, '93-kitchen-book')
    await page.locator('.kit-card button').click()
    if (!last) {
      // Cherries are wrapped in dough; dough alone cannot be cut.
      const [flour, berry] = [[108, 580], [38, 508]]
      const stroke = async () => {
        await pull([50, 372], [120, 372])
        for (const x of [45, 125]) await page.mouse.move(x, 372, { steps: 3 })
        await page.mouse.up()
      }
      await binned()
      await pull(flour, board)
      await page.mouse.up()
      await stroke()
      await hint('начинку')
      await pull(berry, board)
      await page.mouse.up()
      await stroke()
      await shot(page, '94-kitchen-wrapped')
      await pull(board, [255, 215])
      await page.mouse.up()
    }
    await page.getByTestId('kitchen-ready').click()
    await screen(page, 'kitchen-leave')
    assert.equal(await page.locator('.kit-signs').count(), last ? 0 : 1, 'there is nobody to write to after the last shift')
    assert.ok(await page.getByTestId('kitchen-next').isDisabled(), 'first say what it is')
    if (!last) {
      const next = await page.getByTestId('kitchen-next').boundingBox()
      assert.ok(next.y + next.height <= 640, 'the button is on a small screen')
      await shot(page, '93-kitchen-leave')
    }
    await page.locator('.kit-options button').first().click()
    await page.getByTestId('kitchen-next').click()
  }
  for (let i = 0; i < 3; i++) {
    await page.getByTestId('kitchen-open').click()
    await screen(page, 'kitchen-verdict')
    if (i === 2) {
      // Your borsch, taken for something else.
      await shot(page, '94-kitchen-verdict')
      await page.getByTestId('kitchen-replay').click()
      await page.locator('.kit-slip').waitFor({ timeout: 30_000 })
      await shot(page, '95-kitchen-replay')
      await page.getByTestId('kitchen-further').waitFor({ timeout: 60_000 })
    }
    await page.getByTestId('kitchen-further').click()
  }
  await screen(page, 'kitchen-end')
  await shot(page, '96-kitchen-end')
  await context.close()
  step('the broken kitchen: a beetroot is cut and boiled, two more shifts, the show with its replay')
}

/** Three friends cook at once: a note passes on, one goes and comes back in the middle of a shift, and all see the same show. */
async function kitchenFriends() {
  const phones = await Promise.all(['Cook A', 'Cook B', 'Cook C'].map((name) => phone(name, { viewport: { width: 360, height: 640 }, deviceScaleFactor: 1 })))
  const [a, b, c] = phones.map((p) => p.page)
  await a.goto('/games')
  await a.locator('[data-game=kitchen]').click()
  await a.getByTestId('kitchen-create').click()
  await screen(a, 'kitchen-lobby')
  const link = await a.getByTestId('kitchen-link').inputValue()
  await a.getByTestId('kitchen-begin').click()
  await until('A is told to wait for a friend', async () => /дочекайтеся/.test(await a.getByTestId('kitchen-lobby').innerText()))
  // One after another: the seats tell who cooks after whom.
  for (const page of [b, c]) {
    if (page === c) {
      assert.ok(await a.getByTestId('kitchen-apprentice').isChecked(), 'two have an apprentice')
      await shot(a, '96-kitchen-two')
    }
    await page.goto(link, { waitUntil: 'commit' })
    await page.getByTestId('kitchen-join').click()
    await screen(page, 'kitchen-lobby')
  }
  await until('all are in the lobby', async () => (await a.locator('.kit-crew li').count()) === 3)
  assert.equal(await a.getByTestId('kitchen-apprentice').count(), 0, 'three need no apprentice')
  await shot(a, '97-kitchen-lobby')
  for (const button of await a.locator('.kit-card button').all()) assert.ok((await button.boundingBox()).height >= 44)
  await a.getByTestId('kitchen-begin').click()
  const all = (id) => Promise.all([a, b, c].map((page) => page.getByTestId(id).click()))
  await all('kitchen-go')
  for (const page of [a, b, c]) await screen(page, 'kitchen-shift')
  // A puts an onion into the pan: C is the next one there.
  await a.mouse.move(250, 442)
  await a.mouse.down()
  await a.mouse.move(258, 220, { steps: 4 })
  await a.mouse.up()
  await a.getByTestId('kitchen-ready').click()
  await screen(a, 'kitchen-waiting')
  await shot(a, '98-kitchen-waiting')
  await Promise.all([b, c].map((page) => page.getByTestId('kitchen-ready').click()))
  await Promise.all([a, b, c].map(async (page, i) => {
    await page.locator('.kit-signs button').nth(i).click()
    await page.getByTestId('kitchen-next').click()
  }))
  await Promise.all([a, b, c].map((page) => page.locator('.kit-paper li').first().waitFor()))
  assert.deepEqual(await Promise.all([a, b, c].map((page) => page.locator('.kit-paper').innerText())), ['на пательні', 'з водою', 'у каструлі'], 'each has the note of the one before')
  await all('kitchen-go')
  await screen(c, 'kitchen-shift')
  await shot(c, '99-kitchen-found')

  await c.goto('about:blank')
  await c.goBack({ waitUntil: 'commit' })
  await screen(c, 'kitchen-shift')
  await screen(c, 'kitchen-ready')
  await all('kitchen-ready')
  for (const last of [false, true]) {
    await Promise.all([a, b, c].map(async (page) => {
      await page.locator('.kit-options button').first().click()
      await page.getByTestId('kitchen-next').click()
    }))
    if (last) break
    await all('kitchen-go')
    await all('kitchen-ready')
  }
  for (let i = 0; i < 3; i++) {
    for (const page of [a, b, c]) await screen(page, 'kitchen-lid')
    assert.equal(await b.getByTestId('kitchen-open').count(), 0, 'the host opens')
    await a.getByTestId('kitchen-open').click()
    for (const page of [a, b, c]) await screen(page, 'kitchen-verdict')
    if (!i) {
      await shot(b, '9a-kitchen-shown')
      await a.getByTestId('kitchen-replay').click()
      for (const page of [a, b, c]) await screen(page, 'kitchen-who')
      await b.getByTestId('kitchen-skip').click()
      await screen(b, 'kitchen-verdict')
      assert.equal(await c.getByTestId('kitchen-who').count(), 1, 'C still looks')
      await a.getByTestId('kitchen-skip').click()
    }
    await a.getByTestId('kitchen-further').click()
  }
  for (const page of [a, b, c]) await screen(page, 'kitchen-end')
  assert.equal(new Set(await Promise.all([a, b, c].map((page) => page.locator('.kit-bill').innerText()))).size, 1)
  await shot(c, '9b-kitchen-bill')
  await c.getByTestId('kitchen-again').click()
  for (const page of [a, b, c]) await screen(page, 'kitchen-lobby')
  for (const { context } of phones) await context.close()
  step('the kitchen of three friends: notes, a reload in a shift, one show for all, back to the lobby')
}

/** A ride with the helper. The same seed gives the same carpet, and the camera stands until the train goes, so the places are known. */
async function railway() {
  const a = await phone('Rail', { viewport: { width: 360, height: 640 } })
  await a.page.goto('/rail?seed=7')
  await screen(a.page, 'rail-start')
  await a.page.waitForTimeout(700)
  await shot(a.page, '80-rail-start')
  for (const id of ['rail-create', 'rail-alone']) assert.ok((await a.page.getByTestId(id).boundingBox()).height >= 44)
  await a.page.getByTestId('rail-alone').click()
  await a.page.getByTestId('rail-solo').click()
  await screen(a.page, 'rail-ride')
  const hand = (what) => a.page.locator(`[data-testid=rail-hand][aria-label*="${what}"]`)
  const [tree, stone, cart, end] = [[290, 278], [178, 162], [178, 498], [178, 306]]
  const left = () => a.page.getByTestId('rail-left').innerText()
  assert.match(await a.page.getByTestId('rail-hint').innerText(), /дерева/)
  await a.page.waitForTimeout(500)
  await a.page.mouse.click(...tree)
  await hand('дерево 1').waitFor()
  await a.page.mouse.click(...cart)
  await hand('0').waitFor()
  await a.page.mouse.click(...stone)
  await a.page.mouse.click(...cart)
  await shot(a.page, '81-rail-work')
  await hand('залізо').waitFor()
  await until('the wagon has made a rail', async () => +(await a.page.locator('.rail-top [data-load=rail] b').innerText()) > 0)
  // The hands may still be on the way with iron: the first touch gives it, the next takes the rails.
  await until('rails are in the hands', async () => {
    if (await hand('рейки').count()) return true
    await a.page.mouse.click(...cart)
    await a.page.waitForTimeout(1200)
    return (await hand('рейки').count()) > 0
  })
  const before = await left()
  await a.page.mouse.move(...end)
  await a.page.mouse.down()
  await a.page.mouse.move(178, 280, { steps: 4 })
  await a.page.mouse.up()
  await until('a rail is laid by a drawn finger', async () => (await left()) !== before)
  await shot(a.page, '82-rail-laid')
  const box = await a.page.locator('.rail-mute').boundingBox()
  assert.ok(box.width >= 44 && box.height >= 44 && box.x + box.width <= 360 && box.y + box.height <= 640)
  await a.context.close()
  step('the railway: a log and an ingot become a rail, and a finger lays it')
}
/** Two on one carpet: a rail laid by one is seen by the other; one goes and comes back. */
async function railFriends() {
  const phones = await Promise.all(['Rail A', 'Rail B'].map((name) => phone(name, { viewport: { width: 360, height: 640 }, deviceScaleFactor: 1 })))
  const [a, b] = phones
  // The carpet of a room is made by lot, so the test asks each phone what it has been told, and touches cells.
  const wires = phones.map(() => ({ server: null, page: null, ride: null, room: null, sent: [] }))
  await Promise.all(phones.map(({ page }, i) => page.routeWebSocket('**/api/rail/rooms/*/ws', (ws) => {
    const wire = wires[i]
    wire.page = ws
    wire.server = ws.connectToServer()
    ws.onMessage((data) => {
      wire.sent.push(JSON.parse(data))
      wire.server.send(data)
    })
    wire.server.onMessage((data) => {
      const msg = JSON.parse(data)
      if (msg.t === 'room') Object.assign(wire, { room: msg.room, ride: msg.room.ride })
      if (msg.t === 'news') {
        Object.assign(wire.ride, msg.news.set)
        for (const [n, unit] of msg.news.units ?? []) wire.ride.units[n] = unit
        for (const [k, what] of msg.news.cells ?? []) wire.ride.cells[k] = what
        if (msg.news.track) wire.ride.track.splice(msg.news.track[0], Infinity, ...msg.news.track[1])
      }
      ws.send(data)
    })
  })))
  let n = Date.now()
  const touch = (i, x, y) => wires[i].server.send(JSON.stringify({ t: 'touch', n: ++n, x, y }))
  await a.page.goto('/games')
  await a.page.locator('[data-game=rail]').click()
  await a.page.getByTestId('rail-create').click()
  await screen(a.page, 'rail-lobby')
  const link = await a.page.getByTestId('rail-link').inputValue()
  await b.page.goto(link, { waitUntil: 'commit' })
  await b.page.getByTestId('rail-join').click()
  await screen(b.page, 'rail-lobby')
  await until('both are in the lobby', async () => (await a.page.locator('.rail-crew li').count()) === 2)
  await a.page.getByTestId('rail-helper').click() // the server answers with the change
  await until('there is no helper', async () => !(await a.page.getByTestId('rail-helper').isChecked()))
  assert.ok(await b.page.getByTestId('rail-first-ternopil').isDisabled())
  await a.page.getByTestId('rail-first-ternopil').click()
  await until('B sees the road A has chosen', async () => (await b.page.getByTestId('rail-first-ternopil').getAttribute('aria-pressed')) === 'true')
  await shot(a.page, '83-rail-lobby')
  for (const button of await a.page.locator('.rail-card button').all()) assert.ok((await button.boundingBox()).height >= 44)
  await a.page.getByTestId('rail-begin').click()
  for (const { page } of phones) await screen(page, 'rail-ride')
  await until('there are two dolls', () => wires.every((w) => w.ride?.units.length === 2))
  assert.deepEqual([wires[1].ride.full, wires[1].ride.towns], [true, ['ternopil']])

  // One brings a log, the other an ingot; what is laid is on both carpets.
  const byRow = (what) => Object.keys(wires[0].ride.cells).filter((k) => wires[0].ride.cells[k] === what).map((k) => k.split(',').map(Number)).sort((p, q) => p[1] - q[1])
  const cart = () => wires[0].ride.track[Math.floor(wires[0].ride.s - 1.15)]
  const bring = async (i, what) => {
    // On one carpet in fifty the nearest is shut in and cannot be reached: the doll drops the job, and the next one will do.
    const unit = () => wires[i].ride.units[i]
    for (const cell of byRow(what)) {
      touch(i, ...cell)
      await until(`${i} goes for ${what}`, () => unit().n > 0 || unit().jobs.length, 2).catch(() => {})
      await until(`${i} is done with ${what}`, () => unit().n > 0 || !unit().jobs.length)
      if (unit().n > 0) break
    }
    assert.ok(unit().n > 0, `${i} has ${what}`)
    touch(i, ...cart())
    await until(`${i} has given it`, () => !wires[i].ride.units[i].jobs.length)
  }
  await Promise.all([bring(0, 'tree'), bring(1, 'rock')])
  await until('a rail is made', () => wires[0].ride.stock.rail > 0 || wires[0].ride.units.some((u) => u.hand === 'rail'))
  if (!wires[0].ride.units[0].n) touch(0, ...cart())
  await until('A has the rail', () => wires[0].ride.units[0].hand === 'rail' || wires[0].ride.units[1].hand === 'rail')
  const layer = wires[0].ride.units.findIndex((u) => u.hand === 'rail')
  const [ex, ey] = wires[0].ride.track.at(-1)
  await until('no job is left', () => !wires[0].ride.units[layer].jobs.length)
  touch(layer, ex, ey + 1)
  await until('both see the rail', () => wires.every((w) => w.ride.track.at(-1)[1] === ey + 1))
  await a.page.waitForTimeout(400)
  await shot(b.page, '84-rail-two')

  await b.page.goto('about:blank')
  await until('A reads that the computer works for B', async () => /Поки що працює комп/.test(await a.page.getByTestId('rail-hint').innerText()))
  await shot(a.page, '85-rail-led')
  await b.page.goBack({ waitUntil: 'commit' })
  await screen(b.page, 'rail-ride')
  await until('A reads that B is back', async () => /знову тут/.test(await a.page.getByTestId('rail-hint').innerText()))
  await until('B has the doll again', () => !wires[0].ride.units[1].bot)

  // A whole leg takes minutes, so B is told that the train is there; both the road and the thing are chosen.
  const tell = (room) => wires[1].page.send(JSON.stringify({ t: 'room', room: { ...wires[1].room, ...room } }))
  const ride = { ...structuredClone(wires[1].ride), phase: 'station', offer: ['axe', 'basket', 'boots'], roads: ['zhytomyr', 'vinnytsia'], parcels: 2 }
  tell({ ride, vote: { left: 20000, by: ['axe', null], roads: ['vinnytsia', null] } })
  await b.page.getByTestId('rail-road').nth(1).click()
  await b.page.getByTestId('rail-tool').nth(2).click()
  await until('both votes are sent', () => ['road', 'tool'].every((k) => wires[1].sent.some((m) => m.t === 'vote' && m[k] === { road: 'vinnytsia', tool: 'boots' }[k])))
  for (const button of await b.page.locator('.rail-card button').all()) assert.ok((await button.boundingBox()).height >= 44)
  assert.ok(await b.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await shot(b.page, '86-rail-station')
  ride.units.forEach((u, i) => (u.did = [{ tree: 20 }, { parcel: 3 }][i]))
  tell({ phase: 'over', best: 2300, ride: { ...ride, phase: 'won', leg: 2, towns: ['ternopil', 'vinnytsia', 'kyiv'], t: 400, parcels: 5 } })
  await until('everybody has a medal', async () => (await b.page.locator('.rail-medals li').count()) === 2)
  assert.match(await b.page.locator('.rail-medals').innerText(), /Король лісу[^]*Листоноша/)
  await shot(b.page, '87-rail-end')
  for (const { context } of phones) await context.close()
  step('the railway with a friend: one carpet for two, a friend gone and back, the road and the thing chosen, medals')
}
async function offline() {
  const o = await phone('O')
  await o.page.goto('/')
  await screen(o.page, 'home')
  await o.page.evaluate(() => navigator.serviceWorker.ready)
  await until('the worker controls the page', () => o.page.evaluate(() => !!navigator.serviceWorker.controller))
  await o.page.evaluate(() => fetch('/api/rooms/ABC234'))
  const kept = await o.page.evaluate(async () => {
    const all = await Promise.all((await caches.keys()).map(async (name) => (await (await caches.open(name)).keys()).map((r) => r.url)))
    return all.flat()
  })
  assert.ok(kept.length > 3 && !kept.some((url) => url.includes('/api/') || url.endsWith('.woff')), `cached: ${kept}`)

  // Opened once, it is there without the network too.
  await o.page.goto('/crowd')
  await screen(o.page, 'crowd-start')
  await o.page.goto('/rail')
  await screen(o.page, 'rail-start')
  await o.page.goto('/kitchen')
  await screen(o.page, 'kitchen-start')

  await stopWrangler()
  await o.context.setOffline(true)
  await o.page.goto('/crowd?seed=3')
  await o.page.getByTestId('crowd-solo').click()
  await o.page.getByTestId('crowd-night').click()
  await screen(o.page, 'crowd-play')
  await o.page.goto('/rail?seed=7')
  await o.page.getByTestId('rail-alone').click()
  await o.page.getByTestId('rail-solo').click()
  await screen(o.page, 'rail-ride')
  await o.page.goto('/kitchen?seed=5')
  await o.page.getByTestId('kitchen-alone').click()
  await screen(o.page, 'kitchen-brief')
  await o.page.goto('/')
  await screen(o.page, 'home')
  await o.page.getByTestId('offline-note').waitFor()
  assert.ok(await o.page.getByRole('button', { name: 'Грати з другом' }).isDisabled())
  assert.ok(await o.page.getByRole('button', { name: 'Швидка гра' }).isDisabled())
  await shot(o.page, '24-home-offline')

  for (const path of ['/r/ABC234', '/queue?map=any', '/new?mode=friend']) {
    await o.page.goto(path)
    await screen(o.page, 'offline')
  }
  await shot(o.page, '25-offline')

  await o.page.goto('/')
  await o.page.getByRole('button', { name: 'Проти бота' }).click()
  await o.page.locator('[data-map=usa]').click()
  await inMatch(o.page)
  await o.page.goto('/bot?seed=5&first=0')
  await inMatch(o.page)
  await takeTurn(o.page, 0, { fight: true })
  // Up to three attacks, each with its dice.
  await until('the bot has played its turn', async () => (await isOver(o.page)) || (await isActive(o.page, 0)), 30)
  await shot(o.page, '26-bot-offline')
  step('offline: home, a bot match, and plain words about online play')
  await o.context.close()
}

/** The server of the broken phone alone: a match of two over sockets, with a restart in the middle. */
async function phoneServer() {
  const { code } = await (await fetch(`${base}/api/phone/rooms`, { method: 'POST' })).json()
  const open = async (token) => {
    const socket = new WebSocket(`${base.replace('http', 'ws')}/api/phone/rooms/${code}/ws`)
    const got = { socket, room: null, entries: [], errors: [] }
    socket.addEventListener('message', (e) => {
      const msg = JSON.parse(e.data)
      if (msg.t === 'room') got.room = msg.room
      if (msg.t === 'entry') got.entries.push(msg)
      if (msg.t === 'error') got.errors.push(msg.code)
    })
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve)
      socket.addEventListener('error', reject)
    })
    got.send = (msg) => socket.send(JSON.stringify(msg))
    got.send({ t: 'hello', token, profile: { nick: token.slice(0, 8), avatar: 1 } })
    return got
  }
  const tokens = ['phone-ann-token', 'phone-bob-token']
  let players = [await open(tokens[0]), await open(tokens[1])]
  await until('both are in the lobby', () => players.every((p) => p.room?.players.length === 2))
  players[0].send({ t: 'start' })
  await until('the match starts', () => players.every((p) => p.room.phase === 'play'))
  const big = Array.from({ length: 25 }, () => ({ t: 'stroke', c: 0, w: 0, p: Array(1000).fill(400) }))
  players[0].send({ t: 'put', step: 0, value: big, ready: false })
  players[1].send({ t: 'put', step: 0, value: [{ t: 'clear' }], ready: true })
  await until('one is ready', () => players[0].room.players[1].ready)

  await stopWrangler()
  await startWrangler()
  players = [await open(tokens[0]), await open(tokens[1])]
  await until('the match is still there', () => players.every((p) => p.room?.phase === 'play'))
  assert.deepEqual(players[0].room.task.draft, big, 'the drawing survives a restart')
  const late = await open('phone-eve-token')
  await until('a latecomer is told', () => late.errors.includes('started'))

  for (let step = 0; step < 6; step++) {
    await until(`step ${step}`, () => players.every((p) => p.room.task?.step === step))
    const value = step % 2 ? 'здогадка' : big
    for (const p of players) p.send({ t: 'put', step, value, ready: true })
  }
  await until('the reveal', () => players.every((p) => p.room.phase === 'reveal' && p.entries.length === 1))
  players[0].send({ t: 'next', chain: 0, count: 1 })
  await until('the drawing is shown', () => players[1].entries.length === 2)
  assert.deepEqual(players[1].entries[1].entry.value, big)
  for (const p of players) p.socket.close()
  step('broken phone: a match over sockets, with a restart')
}

/** A drag on the drawing sheet, in shares of its side. */
async function drag(page, from, to) {
  const box = await page.getByTestId('phone-live').boundingBox()
  const at = ([x, y]) => [box.x + x * box.width, box.y + y * box.height]
  await page.mouse.move(...at(from))
  await page.mouse.down()
  await page.mouse.move(...at(to), { steps: 8 })
  await page.mouse.up()
}
/** The colour of the drawing at a point, in shares of its side. */
const pixel = (page, x, y) => page.getByTestId('phone-canvas').evaluate((c, [x, y]) => [...c.getContext('2d').getImageData(x * c.width, y * c.height, 1, 1).data].join(), [x, y])
const INK = '46,42,43,255'
const WHITE = '255,255,255,255'
const atStep = (pages, n) => until(`everyone is at step ${n}`, async () => (await Promise.all(pages.map((p) => p.evaluate(() => document.querySelector('[data-testid=phone-step]')?.textContent ?? '')))).every((t) => t.startsWith(`${n} /`)), 20)
const ready = (page) => page.getByTestId('phone-ready').click()

async function phoneGame() {
  const small = { viewport: { width: 360, height: 640 } }
  // The code of the game may fail to come: a bad network, or a deployment since the page was opened.
  const lost = await phone('PL', { serviceWorkers: 'block' })
  await lost.page.route('**/assets/PhoneApp-*.js', (route) => route.abort())
  await lost.page.goto('/phone')
  await screen(lost.page, 'phone-load-failed')
  await lost.context.close()
  errors.splice(0, errors.length, ...errors.filter((e) => !e.startsWith('PL:')))
  const [a, b] = [await phone('PA', small), await phone('PB', small)]
  await a.page.goto('/games')
  await a.page.locator('[data-game=phone]').click()
  await screen(a.page, 'phone-start')
  await shot(a.page, '30-phone-start')
  await a.page.locator('.screen-footer .primary').click()
  await screen(a.page, 'phone-lobby')
  const link = await a.page.getByTestId('invite-link').inputValue()
  assert.match(link, /\/phone\/r\/[A-Z0-9]{6}$/)
  assert.ok(await a.page.locator('.screen-footer .primary').isDisabled(), 'one cannot start alone')
  await b.page.goto(link)
  await screen(b.page, 'phone-invited')
  await b.page.locator('.screen-footer .primary').click()
  await screen(b.page, 'phone-lobby')
  await shot(a.page, '31-phone-lobby')
  await a.page.locator('.screen-footer .primary:not(:disabled)').click()

  // Round one: both draw a phrase of the game.
  const pages = [a.page, b.page]
  await atStep(pages, 1)
  await screen(a.page, 'phone-canvas')
  assert.equal(await a.page.evaluate(() => document.documentElement.scrollHeight), 640, 'the drawing screen fits a small phone')
  assert.ok((await a.page.getByTestId('phone-canvas').boundingBox()).width >= 260, 'the sheet is big enough')
  await drag(a.page, [0.1, 0.5], [0.9, 0.5])
  assert.equal(await pixel(a.page, 0.5, 0.5), INK, 'the pencil draws')
  await a.page.getByTestId('tool-shape').click()
  await a.page.getByTestId('shape-rect').click()
  await drag(a.page, [0.2, 0.1], [0.8, 0.4])
  assert.equal(await pixel(a.page, 0.2, 0.25), INK, 'a rectangle has sides')
  assert.equal(await pixel(a.page, 0.5, 0.25), WHITE, 'and is empty')
  await a.page.getByRole('button', { name: 'Червоний' }).click()
  await a.page.getByTestId('tool-fill').click()
  await drag(a.page, [0.5, 0.25], [0.5, 0.25])
  assert.equal(await pixel(a.page, 0.5, 0.25), '229,50,45,255', 'the fill paints inside')
  assert.equal(await pixel(a.page, 0.05, 0.05), WHITE, 'and not outside')
  await a.page.getByTestId('tool-undo').click()
  assert.equal(await pixel(a.page, 0.5, 0.25), WHITE, 'undo takes the fill back')
  await shot(a.page, '32-phone-draw')
  await a.page.reload()
  await screen(a.page, 'phone-canvas')
  await until('the drawing is still there after a reload', async () => (await pixel(a.page, 0.5, 0.5)) === INK)
  await ready(a.page)
  await drag(b.page, [0.5, 0.1], [0.5, 0.9])
  await ready(b.page)

  // Then both guess.
  await atStep(pages, 2)
  // With the keyboard open the screen is short: the picture to guess keeps its shape.
  await a.page.setViewportSize({ width: 360, height: 400 })
  const prompt = await a.page.getByTestId('phone-prompt').boundingBox()
  assert.ok(Math.abs(prompt.width - prompt.height) < 2, `the drawing stays square: ${prompt.width}x${prompt.height}`)
  await a.page.setViewportSize(small.viewport)
  for (const page of pages) {
    await page.getByTestId('phone-text').fill('здогадка')
    await ready(page)
  }
  for (const step of [3, 5]) {
    await atStep(pages, step)
    for (const page of pages) await ready(page)
    await atStep(pages, step + 1)
    for (const page of pages) {
      await page.getByTestId('phone-text').fill(`здогадка ${step}`)
      await ready(page)
    }
  }

  await screen(a.page, 'phone-reveal')
  await screen(b.page, 'phone-reveal')
  assert.equal(await b.page.getByTestId('phone-next').count(), 0, 'only the host turns the pages')
  const entries = (page) => page.locator('.phone-entry').count()
  for (let i = 0; i < 2; i++) await a.page.getByTestId('phone-next').click()
  await until('both see the whole chain', async () => (await entries(a.page)) === 3 && (await entries(b.page)) === 3)
  await shot(b.page, '33-phone-reveal')
  for (let i = 0; i < 15; i++) await a.page.getByTestId('phone-next').click()
  await screen(a.page, 'phone-again')
  // A funny round goes on: the last one, or any shown before it, as one picture.
  await b.page.getByTestId('phone-export').waitFor()
  assert.equal(await b.page.locator('.phone-export-others button').count(), 5)
  const saved = b.page.waitForEvent('download')
  await b.page.getByRole('button', { name: 'Переслати ланцюжок 1' }).click()
  const file = await (await saved).path()
  const picture = readFileSync(file)
  assert.equal(picture.subarray(1, 4).toString(), 'PNG')
  assert.equal(picture.readUInt32BE(16), 720, 'a short chain stands in one column')
  assert.ok(picture.readUInt32BE(20) > 700, 'with its drawing')
  if (shots) copyFileSync(file, join(shots, '34-phone-picture.png'))
  await until('the player is told', async () => /збережено/.test(await b.page.getByTestId('export-news').innerText().catch(() => '')))
  // Nothing of it is under the bar at the bottom of a small phone.
  await until('the news is in sight', async () => {
    const [news, footer] = [await b.page.getByTestId('export-news').boundingBox(), await b.page.locator('.screen-footer').boundingBox()]
    return news.y + news.height <= footer.y + 1
  })
  await shot(b.page, '35-phone-export')
  step('broken phone: two play with drawing, shapes, fill, a reload, the reveal and a saved chain')

  // The same company and one more.
  await a.page.getByTestId('phone-again').click()
  await screen(a.page, 'phone-lobby')
  await screen(b.page, 'phone-lobby')
  const c = await phone('PC', small)
  await c.page.goto(link)
  await c.page.locator('.screen-footer .primary').click()
  await screen(c.page, 'phone-lobby')
  await until('three are in', async () => (await a.page.locator('.phone-player').count()) === 3)
  await a.page.locator('.screen-footer .primary').click()
  const three = [a.page, b.page, c.page]
  for (const [n, kind] of [[1, 'write'], [2, 'draw'], [3, 'guess'], [4, 'draw']]) {
    await atStep(three, n)
    for (const [i, page] of three.entries()) {
      if (kind === 'draw') await drag(page, [0.2, 0.2 + i * 0.2], [0.8, 0.3 + i * 0.2])
      else await page.getByTestId('phone-text').fill(`фраза ${i}`)
      await ready(page)
    }
  }
  await screen(c.page, 'phone-reveal')
  for (const g of [a, b, c]) await g.context.close()
  step('broken phone: three play their own phrases')
}

/** Submarines against the computer, on a small phone: a whole match, taken up after a reload, then without a network. */
async function submarines() {
  const { page, context } = await phone('SUB', { viewport: { width: 360, height: 640 } })
  const place = async () => {
    const box = await page.getByTestId('sub-chart').boundingBox()
    await page.mouse.click(box.x + box.width * (5.5 / 12), box.y + box.height * 0.75)
    await page.locator('.sub-ready').click()
    await screen(page, 'sub-match')
  }
  const turnNow = () => page.evaluate(() => Number(document.querySelector('[data-testid=sub-match]')?.dataset.turn ?? 0))
  const turn = async () => {
    const before = await turnNow()
    const hit = page.locator('.sub-hit')
    if (await hit.count()) await hit.click({ timeout: 2000 }).catch(() => {})
    const open = page.locator('.sub-compass g[aria-disabled=false]')
    if (await open.count()) await open.first().click()
    else await page.locator('[data-system=surface]').click()
    await page.getByTestId('sub-ready').click()
    return before
  }
  await page.goto('/sub')
  await screen(page, 'sub-start')
  await shot(page, '40-sub-start')
  await page.getByTestId('sub-wolf').click()
  await screen(page, 'sub-place')
  await place()
  await turn()
  await until('the turn is played', async () => (await turnNow()) === 2)
  await page.getByTestId('sub-tab').click()
  await screen(page, 'sub-engine-help')
  await shot(page, '41-sub-engine-help')
  await page.locator('[data-testid=sub-engine-help] .sub-ready').click()
  for (const button of await page.locator('.sub-valve, .sub-charge, .sub-match footer button').all()) {
    const box = await button.boundingBox()
    assert.ok(box.width >= 43.9 && box.height >= 43.9 && box.x + box.width <= 360 && box.y + box.height <= 640, `fits a finger and the screen: ${await button.innerText()}`)
  }
  await page.locator('.sub-valve.open').first().click()
  await shot(page, '41-sub-engine')
  await page.getByTestId('sub-tab').click()
  await page.getByTestId('sub-tab').click()
  assert.equal(await page.getByTestId('sub-engine-help').count(), 0, 'explained once')
  await page.getByTestId('sub-tab').click()
  await page.reload()
  await screen(page, 'sub-start')
  await page.getByTestId('sub-resume').click()
  await screen(page, 'sub-match')
  assert.equal(await turnNow(), 2, 'the same turn after a reload')
  await context.setOffline(true)
  const played = async () => {
    for (let i = 0; i < 150 && !(await page.getByTestId('sub-finale').count()); i++) {
      // After the last blow the buttons are off, and the blast gives way to the end.
      await turn().catch(() => page.waitForTimeout(300))
    }
  }
  page.setDefaultTimeout(2500)
  await played()
  page.setDefaultTimeout(15000)
  await screen(page, 'sub-finale')
  assert.match(await page.getByTestId('sub-finale').innerText(), /потоплено|на дні/i, 'the end is told')
  assert.match(await page.getByTestId('sub-say').textContent(), /Торпеда ворога|влучання|Зачепи/, 'the last blow is told')
  await shot(page, '42-sub-finale')
  await page.getByTestId('sub-to-debrief').click()
  await screen(page, 'sub-debrief')
  await shot(page, '43-sub-debrief')
  await page.getByTestId('sub-again').click()
  await screen(page, 'sub-place')
  await context.setOffline(false)
  await context.close()
  step('submarines: a match against the computer, a reload, no network')
}

/** Where the boat of this phone is, as [column, row]. */
const boatAt = (page) =>
  page.evaluate(() => /translate\(([\d.]+)px, ([\d.]+)px\)/.exec(document.querySelector('[data-testid=sub-chart] .sub-boat').style.transform).slice(1).map((v) => (Number(v) - 15) / 30))
const tapSea = async (page, [c, r]) => {
  const box = await page.getByTestId('sub-chart').boundingBox()
  await page.mouse.click(box.x + (box.width * (c + 0.5)) / 12, box.y + (box.height * (r + 0.5)) / 10)
}
const subTurn = (page) => page.evaluate(() => Number(document.querySelector('[data-testid=sub-match]')?.dataset.turn ?? 0))
const SMALL = { viewport: { width: 360, height: 640 } }
const fitsScreen = async (page, selector) => {
  for (const button of await page.locator(selector).all()) {
    const box = await button.boundingBox()
    assert.ok(box.width >= 43.9 && box.height >= 39.9 && box.x >= 0 && box.x + box.width <= 360.1 && box.y + box.height <= 640.1, `fits: ${await button.innerText()} ${JSON.stringify(box)}`)
  }
}

/** Two phones in their own boats, to the end and back to the lobby. */
async function submarineDuel() {
  const a = await phone('SA', SMALL)
  const b = await phone('SB', SMALL)
  await a.page.goto('/sub')
  await a.page.getByTestId('sub-friends').click()
  await screen(a.page, 'sub-lobby')
  assert.ok(await a.page.getByTestId('sub-begin').isDisabled(), 'not alone')
  await b.page.goto(await a.page.getByTestId('sub-invite-link').inputValue())
  await screen(b.page, 'sub-invited')
  await shot(b.page, '44-sub-invited')
  await b.page.getByTestId('sub-join').click()
  await screen(b.page, 'sub-lobby')
  await until('both boats have a crew', async () => (await a.page.locator('.sub-mate').count()) === 2)
  await shot(a.page, '45-sub-lobby')
  await a.page.getByTestId('sub-begin').click()
  for (const [page, at] of [[a.page, [4, 7]], [b.page, [7, 7]]]) {
    await screen(page, 'sub-place')
    await tapSea(page, at)
    if (page === a.page) await shot(page, '46-sub-place')
    await page.locator('.sub-match footer .sub-ready').click()
  }
  const pages = [a.page, b.page]
  for (const page of pages) await screen(page, 'sub-match')
  const headings = [[0, -1], [1, 0], [0, 1], [-1, 0]]
  let reloaded = false
  for (let n = 0; n < 40 && !(await a.page.getByTestId('sub-finale').count()); n++) {
    const now = await subTurn(a.page)
    for (const page of pages) {
      const hit = page.locator('.sub-hit')
      if (await hit.count()) await hit.click({ timeout: 2000 }).catch(() => {})
    }
    if (await a.page.getByTestId('sub-finale').count()) break
    const cells = await Promise.all(pages.map(boatAt))
    const far = ([x, y], [u, v]) => Math.abs(x - u) + Math.abs(y - v)
    const torpedo = a.page.locator('[data-system=torpedo]')
    const near = Math.max(Math.abs(cells[0][0] - cells[1][0]), Math.abs(cells[0][1] - cells[1][1])) < 2
    if (!near && far(...cells) <= 4 && (await torpedo.isEnabled())) {
      await torpedo.click()
      await tapSea(a.page, cells[1])
    }
    for (const [i, page] of pages.entries()) {
      const open = await page.locator('.sub-compass g[role=button]').evaluateAll((all) => all.flatMap((g, h) => (g.getAttribute('aria-disabled') === 'false' ? [h] : [])))
      const after = (h) => Math.abs(far([cells[i][0] + headings[h][0], cells[i][1] + headings[h][1]], cells[1 - i]) - 3)
      if (open.length) await page.locator('.sub-compass g[role=button]').nth(open.sort((x, y) => after(x) - after(y))[0]).click()
      else await page.locator('.sub-match [data-system=surface]').click()
    }
    if (now === 2 && !reloaded) {
      // What was chosen is still there after a reload.
      reloaded = true
      await b.page.reload()
      await screen(b.page, 'sub-match')
      await until('the course is kept', async () => (await b.page.locator('.sub-compass [aria-pressed=true], .sub-tab.on').count()) === 1)
    }
    await a.page.getByTestId('sub-ready').click()
    await b.page.getByTestId('sub-ready').click()
    await until('the turn is played', async () => (await subTurn(a.page)) > now || (await a.page.locator('.sub-hit, .sub-finale').count()) > 0)
  }
  for (const page of pages) await screen(page, 'sub-finale')
  assert.match(await a.page.getByTestId('sub-finale').innerText(), /Ворог на дні/i)
  assert.match(await b.page.getByTestId('sub-finale').innerText(), /потоплено/i)
  for (const page of pages) {
    await page.getByTestId('sub-to-debrief').click()
    await screen(page, 'sub-debrief')
  }
  await shot(b.page, '47-sub-debrief')
  await a.page.getByTestId('sub-again').click()
  await screen(a.page, 'sub-lobby')
  await screen(b.page, 'sub-debrief')
  await b.page.getByTestId('sub-again').click()
  await screen(b.page, 'sub-lobby')
  await a.context.close()
  await b.context.close()
  step('submarines by link: two boats to the end, a reload, the lobby again')
}

/** Four phones, two in a boat, each with their own instruments. */
async function submarineCrews() {
  const crew = []
  for (const name of ['SC', 'SD', 'SE', 'SF']) crew.push(await phone(name, SMALL))
  const pages = crew.map((p) => p.page)
  await pages[0].goto('/sub')
  await pages[0].getByTestId('sub-friends').click()
  await screen(pages[0], 'sub-lobby')
  for (const page of pages.slice(1)) {
    await page.goto(await pages[0].getByTestId('sub-invite-link').inputValue())
    await page.getByTestId('sub-join').click()
    await screen(page, 'sub-lobby')
  }
  const mates = (page, side) => page.getByTestId(`sub-crew-${side}`).locator('.sub-mate')
  await until('two in each boat', async () => (await mates(pages[0], 0).count()) === 2 && (await mates(pages[0], 1).count()) === 2)
  await shot(pages[0], '48-sub-lobby-four')
  // The first and the third are in one boat, and change posts.
  await mates(pages[0], 0).getByRole('button').click()
  await until('the posts are changed', async () => /ви/.test(await mates(pages[2], 0).first().innerText()))
  await fitsScreen(pages[0], '.sub-lobby footer button')
  await pages[0].getByTestId('sub-begin').click()
  const [captain, radio, enemy, enemyRadio] = [pages[2], pages[0], pages[1], pages[3]]
  await screen(radio, 'sub-place')
  await shot(radio, '49-sub-place-crew')
  assert.ok(await radio.locator('.sub-match footer .sub-ready').isDisabled(), 'the captain chooses')
  for (const page of [captain, enemy]) {
    await tapSea(page, page === captain ? [4, 7] : [8, 7])
    await page.locator('.sub-match footer .sub-ready').click()
  }
  for (const page of pages) await screen(page, 'sub-match')
  assert.equal(await radio.locator('.sub-compass g[aria-disabled=false]').count(), 0, 'the course is the captain’s')
  await captain.locator('.sub-compass g[aria-disabled=false]').first().click()
  await until('the mate sees the course', async () => (await radio.locator('.sub-compass [aria-pressed=true]').count()) === 1)
  await radio.getByTestId('sub-flag').click()
  await screen(radio, 'sub-signals')
  await shot(radio, '50-sub-signals')
  await radio.locator('[data-signal=there1]').click()
  await until('the captain hears the signal', async () => /Туди/.test(await captain.getByTestId('sub-say').innerText()))
  await radio.getByTestId('sub-flag').click()
  await radio.getByTestId('sub-mark').click()
  await tapSea(radio, [9, 7])
  await until('the captain sees the mark', async () => (await captain.locator('.sub-pin').count()) === 1)
  assert.equal(await enemy.locator('.sub-pin').count(), 0, 'the enemy does not')
  await shot(captain, '51-sub-captain')
  await fitsScreen(captain, '.sub-match button')
  await captain.getByTestId('sub-ready').click()
  await until('the captain waits by name', async () => /Чекаємо/.test(await captain.getByTestId('sub-say').innerText()))
  await enemy.locator('.sub-compass g[aria-disabled=false]').first().click()
  for (const page of [radio, enemy, enemyRadio]) await page.getByTestId('sub-ready').click()
  await until('the turn is played', async () => (await subTurn(captain)) === 2)
  assert.equal(await captain.locator('.sub-pin').count(), 0, 'a mark is for one turn')
  await shot(radio, '52-sub-radio')

  // The captain vanishes: from the next turn the radio operator steers too.
  await crew[2].context.setOffline(true)
  await captain.close()
  await enemy.locator('.sub-compass g[aria-disabled=false]').first().click()
  for (const page of [radio, enemy, enemyRadio]) await page.getByTestId('sub-ready').click()
  await until('nobody waits for the captain', async () => (await subTurn(radio)) === 3)
  assert.ok((await radio.locator('.sub-compass g[aria-disabled=false]').count()) > 0, 'the mate steers')
  for (const p of crew) await p.context.close()
  step('submarines by crews: posts, signals, a mark, a captain who vanishes')
}

/** Katya (21) and Yurko (22) are friends since the broken phone. */
async function submarineCalls(start, hook) {
  const PHOTO = 'https://t.me/i/userpic/320/katya.svg'
  const last = (method) => botCalls.findLast((c) => c.method === method)
  const menu = await start(21)
  const friend = menu.reply_markup.inline_keyboard.flat().find((x) => x.text === '👤 Юрко')
  await hook({ callback_query: { id: 'q', from: { id: 21 }, data: friend.callback_data, message: { message_id: 1 } } })
  const game = last('editMessageText').reply_markup.inline_keyboard.flat().find((x) => x.text === '⚓ Тихий хід')
  const before = botCalls.length
  const a = await telegramPhone('STA', { id: 21, first_name: 'Катя', photo_url: PHOTO }, undefined, game.web_app.url.replace(base, ''))
  await screen(a.page, 'sub-lobby')
  const news = () => a.page.getByTestId('sub-call-news').innerText().catch(() => '')
  await until('the inviter is told', async () => /Юрко: запрошення надіслано/.test(await news()))
  const invitation = botCalls.slice(before).find((c) => c.method === 'sendMessage')
  assert.equal(invitation.chat_id, 22)
  assert.equal(invitation.text, '⚓ Катя кличе в Тихий хід')
  const [enter, notNow] = invitation.reply_markup.inline_keyboard[0]
  await hook({ callback_query: { id: 'q', from: { id: 22 }, data: notNow.callback_data, message: { message_id: 1 } } })
  await until('the refusal is shown', async () => /Юрко зараз не може/.test(await news()))
  const field = a.page.getByTestId('sub-invite-link')
  await until('the invitation leads into Telegram', async () => /startapp=s_[A-Z0-9]{6}$/.test(await field.inputValue()))
  const code = (await field.inputValue()).slice(-6)
  assert.equal(enter.web_app.url, `${base}/sub/r/${code}`)
  await shot(a.page, '53-sub-telegram-lobby')
  assert.ok((await a.page.locator('.sub-lobby h1').boundingBox()).y >= 70, 'clear of the buttons of Telegram')
  // After all, by the link.
  const b = await telegramPhone('STB', { id: 22, first_name: 'Юрко' }, `s_${code}`)
  await screen(b.page, 'sub-lobby')
  const face = (nick) => b.page.locator('.sub-mate', { hasText: nick }).locator(`img[src="${PHOTO}"]`)
  await until('the friend sees the photo from Telegram', async () => (await face('Катя').count()) === 1 && (await face('Катя').evaluate((i) => i.naturalWidth)) > 0)
  assert.equal(await face('Юрко').count(), 0, 'a player without a photo is drawn')
  await shot(b.page, '53-sub-telegram-photo')
  await a.page.locator('[data-testid=sub-begin]:not(:disabled)').click()
  for (const p of [a, b]) {
    await screen(p.page, 'sub-place')
    await tapSea(p.page, p === a ? [4, 7] : [6, 7])
    await p.page.locator('.sub-match footer .sub-ready').click()
  }
  await screen(a.page, 'sub-match')
  await screen(b.page, 'sub-match')
  await shot(b.page, '54-sub-telegram-match')
  await b.page.evaluate(() => window.pressBack())
  await screen(b.page, 'sub-menu')
  // What an older version let players choose is gone, and its address leads home.
  await a.page.evaluate(() => {
    localStorage.setItem('conquest.profile', JSON.stringify({ nick: 'Адмін', avatar: 2, drawn: true }))
    history.pushState(null, '', '/profile')
  })
  await a.page.reload()
  await screen(a.page, 'home')
  assert.equal(await a.page.locator('.profile-chip span').innerText(), 'Катя')
  assert.equal(await a.page.locator(`.profile-chip img[src="${PHOTO}"]`).count(), 1)
  assert.equal(await a.page.evaluate(() => localStorage.getItem('conquest.profile')), null)
  await a.context.close()
  await b.context.close()
  step('submarines in Telegram: the menu of the bot, a call, a refusal, one-tap entry, back button')
}

/** From the menu of the bot to a lobby of the bear, with a refusal and an entry by the link. */
async function bearCalls(start, hook) {
  const last = (method) => botCalls.findLast((c) => c.method === method)
  const menu = await start(21)
  const friend = menu.reply_markup.inline_keyboard.flat().find((x) => x.text === '👤 Юрко')
  await hook({ callback_query: { id: 'q', from: { id: 21 }, data: friend.callback_data, message: { message_id: 1 } } })
  const game = last('editMessageText').reply_markup.inline_keyboard.flat().find((x) => x.text === '🐻 Ведмідь на велосипеді')
  const before = botCalls.length
  const a = await telegramPhone('BTA', { id: 21, first_name: 'Катя' }, undefined, game.web_app.url.replace(base, ''))
  await screen(a.page, 'bear-lobby')
  const news = () => a.page.getByTestId('bear-call-news').innerText().catch(() => '')
  await until('the inviter is told', async () => /Юрко: запрошення надіслано/.test(await news()))
  const invitation = botCalls.slice(before).find((c) => c.method === 'sendMessage')
  assert.equal(invitation.chat_id, 22)
  assert.equal(invitation.text, '🐻 Катя кличе на велосипед до ведмедя')
  const [enter, notNow] = invitation.reply_markup.inline_keyboard[0]
  await hook({ callback_query: { id: 'q', from: { id: 22 }, data: notNow.callback_data, message: { message_id: 1 } } })
  await until('the refusal is shown', async () => /Юрко зараз не може/.test(await news()))
  const field = a.page.getByTestId('bear-link')
  await until('the invitation leads into Telegram', async () => /startapp=b_[A-Z0-9]{6}$/.test(await field.inputValue()))
  const code = (await field.inputValue()).slice(-6)
  assert.equal(enter.web_app.url, `${base}/bear/r/${code}`)
  await shot(a.page, '62-bear-telegram-lobby')
  const b = await telegramPhone('BTB', { id: 22, first_name: 'Юрко' }, `b_${code}`)
  await screen(b.page, 'bear-lobby')
  await until('both are on the bicycle', async () => /ліва половина[\s\S]*права половина/.test(await a.page.getByTestId('bear-lobby').innerText()))
  await a.context.close()
  await b.context.close()
  step('the bear in Telegram: the menu of the bot, a call, a refusal, one-tap entry')
}

/** A spent limit of the hosting is not taken for a lost network. */
async function serverTrouble() {
  const a = await phone('Trouble')
  await a.page.goto('/bear')
  await a.page.route('**/api/bear/rooms', (route) => route.fulfill({ status: 429, body: 'error code: 1027' }))
  await a.page.getByTestId('bear-create').click()
  await a.page.getByTestId('trouble').waitFor()
  assert.match(await a.page.getByTestId('trouble').innerText(), /вичерпав ліміт/)
  await shot(a.page, '63-trouble')
  await a.page.unroute('**/api/bear/rooms')
  await a.page.getByTestId('bear-create').click()
  await screen(a.page, 'bear-lobby')
  assert.equal(await a.page.getByTestId('trouble').count(), 0, 'gone once the server answers')
  await a.context.close()
  step('a spent limit is told apart from a lost network')
}

/** Two phones and one bear. */
async function bear() {
  const a = await phone('Bear A')
  const b = await phone('Bear B')
  // How hard a finger pulls is counted in every frame, and frames are slow here without a graphics card. So the server hears of
  // each phone evenly, as from a real one, and from the page only whether the pedal is held.
  // These two never balance, so in the end they would break the ride. Once nothing is told, they leave the bear to its instinct.
  const riders = new Map()
  for (const { page } of [a, b])
    await page.routeWebSocket('**/api/bear/rooms/*/ws', (ws) => {
      const rider = { server: ws.connectToServer(), n: 0, foot: null }
      riders.set(page, rider)
      ws.onMessage((data) => {
        const msg = JSON.parse(data)
        if (msg.t !== 'pull') return rider.server.send(data)
        Object.assign(rider, { n: msg.n, foot: msg.pull.foot === null ? null : 0.5 })
      })
    })
  await a.page.goto('/bear')
  await a.page.getByTestId('bear-create').click()
  await screen(a.page, 'bear-lobby')
  await b.page.goto(await a.page.getByTestId('bear-link').inputValue())
  await b.page.getByTestId('bear-join').click()
  await screen(b.page, 'bear-lobby')
  assert.match(await b.page.getByTestId('bear-lobby').innerText(), /ліва половина[\s\S]*права половина/)
  // Two may share the bear by halves or by feet and hands; one of them, until they change places on the way.
  const [halves, roles] = ['bear-halves', 'bear-roles'].map((id) => a.page.getByTestId(id))
  await roles.click()
  await until('one has the feet, the other the hands', async () => /обидві ноги[\s\S]*обидві руки/.test(await b.page.getByTestId('bear-lobby').innerText()))
  assert.equal(await halves.isChecked(), false)
  await a.page.getByTestId('bear-swap').click()
  await until('the changes may take in both', async () => (await a.page.getByTestId('bear-swap').isChecked()) && (await roles.isChecked()))
  await halves.click()
  await until('both ways are on', async () => (await halves.isChecked()) && (await roles.isChecked()))
  await b.page.getByTestId('bear-swap-on').waitFor()
  await shot(a.page, '60-bear-lobby')
  // From the start: while the road is still being loaded, a silent phone would count as gone and the bear would set off alone.
  const telling = setInterval(() => riders.forEach(({ server, n, foot }) => server.send(JSON.stringify({ t: 'pull', n, pull: { foot, hand: null, body: null } }))), 100)
  await a.page.getByTestId('bear-begin').click()
  await screen(a.page, 'bear-ride')
  await screen(b.page, 'bear-ride')
  const metres = async ({ page }) => Number(/^\d+/.exec(await page.getByTestId('bear-stats').innerText())?.[0] ?? 0)
  await a.page.keyboard.down('KeyW')
  await a.page.waitForTimeout(3000)
  // One foot never gets further than 9.2 m before the bear falls, however slow this machine is.
  assert.ok((await metres(a)) < 10, 'one foot does not get far')
  await b.page.keyboard.down('KeyW')
  // About 6 s, more where the machine is slow.
  await until('the bear rides', async () => (await metres(a)) >= 14, 30)
  const [here, there] = await Promise.all([metres(a), metres(b)])
  assert.ok(Math.abs(here - there) <= 3, `both phones show the same place: ${here} and ${there}`)
  await shot(b.page, '61-bear-ride')
  clearInterval(telling)
  // A phone that comes back finds the ride going on.
  await b.page.goto('about:blank')
  // The friend is told that the computer rides for the one who has gone, and that they are back.
  await until('the computer rides for B', async () => (await a.page.locator('.bear-crew .led').innerText().catch(() => '')).includes('веде комп’ютер'))
  await a.page.waitForTimeout(300)
  await shot(a.page, '68-bear-led')
  await b.page.goBack()
  await screen(b.page, 'bear-ride')
  await until('the rider is back on the road', async () => (await metres(b)) >= 14)
  // They change places on the way.
  const crew = async ({ page }) => page.locator('.bear-crew').innerText()
  await until('the riders have changed places', async () => /обидві ноги/.test(await crew(a)) && /обидві руки/.test(await crew(b)), 40)
  assert.equal(await a.page.getByTestId('bear-bars').count(), 0, 'the feet have no bars')
  assert.equal(await b.page.getByTestId('bear-crank').count(), 0, 'the hands have no pedals')
  await shot(b.page, '66-bear-swapped')
  await a.context.close()
  await b.context.close()
  step('the bear: two phones ride together, one comes back, they change places')
}

/** Without friends: one tap from the first screen, and the whole bear is yours. */
async function bearAlone() {
  const a = await phone('Alone', { viewport: { width: 360, height: 640 } })
  await a.page.goto('/bear')
  await screen(a.page, 'bear-start')
  await shot(a.page, '65-bear-start')
  await a.page.getByTestId('bear-alone').click()
  await screen(a.page, 'bear-ride')
  await a.page.keyboard.down('KeyW')
  await until('one rider moves the bear', async () => Number(/^\d+/.exec(await a.page.getByTestId('bear-stats').innerText())?.[0] ?? 0) >= 12, 30)
  await a.context.close()
  step('the bear without friends: one tap and off')
}

/** The fair at the end. The ride there takes minutes, so the message of the server that it is over is told early. */
async function bearFair() {
  const a = await phone('Fair', { viewport: { width: 360, height: 640 } })
  let finish
  await a.page.routeWebSocket('**/api/bear/rooms/*/ws', (ws) => {
    const server = ws.connectToServer()
    let room
    server.onMessage((data) => {
      const msg = JSON.parse(data)
      if (msg.t === 'room') room = msg.room
      if (!finish?.done) ws.send(data)
    })
    finish = (end = {}) => {
      finish.done = true
      const names = ['Соломія', 'Дуже-Дуже-Довге-Ім’я', 'Тарас', 'Оля']
      const players = [...room.players, ...names.map((nick, i) => ({ nick, avatar: i + 1, online: true, parts: ['body'] }))]
      ws.send(JSON.stringify({ t: 'room', room: { ...room, players, phase: 'over', medals: ['motor', 'dreamyFoot', 'ownMind', 'ringer', 'dancer'], ride: { ...room.ride, d: 1000.05, x: 0, v: 5, t: 251.4, falls: 1, cargo: 2, done: true, ...end } } }))
    }
    ws.onMessage((data) => {
      if (JSON.parse(data).t === 'again') finish.done = false
      server.send(data)
    })
  })
  await a.page.goto('/bear')
  await a.page.getByTestId('bear-create').click()
  await a.page.getByTestId('bear-begin').click()
  await screen(a.page, 'bear-ride')
  await a.page.waitForTimeout(500)
  finish()
  await screen(a.page, 'bear-over')
  const text = await a.page.getByTestId('bear-over').innerText()
  assert.match(text, /2690 очок[\s\S]*Вулик і мед удома[\s\S]*Падінь: 1\. Час: 4:11[\s\S]*1000 за дорогу \+ 345 за час[\s\S]*Нога-мотор[\s\S]*Тулуб-танцюрист/)
  await a.page.waitForTimeout(500)
  await shot(a.page, '64-bear-fair')
  const box = await a.page.getByTestId('bear-again').boundingBox()
  assert.ok(box.y + box.height <= 640, 'the buttons are on a small screen even with five riders')
  // The same after a last fall on the way: nothing to celebrate, and no points.
  finish({ d: 312.4, down: 1, falls: 4, cargo: 0 })
  await until('the ride has ended on the way', async () => /Приїхали[\s\S]*\b0 очок[\s\S]*688 м/.test(await a.page.getByTestId('bear-over').innerText()))
  await a.page.waitForTimeout(700)
  await shot(a.page, '67-bear-broken')
  await a.context.close()
  step('the bear at the fair: a medal for each rider')
}

async function sizes() {
  if (!shots) return
  for (const [name, viewport] of [['360x640', { width: 360, height: 640 }], ['1280x800', { width: 1280, height: 800 }]]) {
    const g = await phone(name, { viewport })
    await g.page.goto('/')
    await screen(g.page, 'home')
    await shot(g.page, `home-${name}`)
    await g.page.goto('/games')
    await screen(g.page, 'games')
    await shot(g.page, `games-${name}`)
    await g.page.emulateMedia({ colorScheme: 'dark' })
    await shot(g.page, `games-dark-${name}`)
    await g.context.close()
  }
}

try {
  await startWrangler()
  step('server up')
  // The bear is drawn in 3D, here without a graphics card.
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
  // PART=1, 2 and 3 can run at the same time, once the app is built.
  const parts = [[friendMatch, cards, queue, telegram, railFriends, kitchen], [kitchenFriends, phoneServer, phoneGame, submarines, submarineDuel, submarineCrews, crowd, railway], [bear, bearAlone, bearFair, crowdFriends, serverTrouble, sizes, install, offline]]
  for (const run of process.env.PART ? parts[process.env.PART - 1] : parts.flat()) await run()
  assert.deepEqual(errors, [], 'no page errors')
  step('PASS')
} catch (error) {
  console.error(error)
  console.error(log.slice(-3000))
  process.exitCode = 1
} finally {
  await browser?.close()
  await stopWrangler()
  telegramApi.close()
  arenaServer.close()
  rmSync(state, { recursive: true, force: true })
}
