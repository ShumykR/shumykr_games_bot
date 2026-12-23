// End-to-end check of the server under `wrangler dev`: two WebSocket clients play a full game,
// wrangler is restarted mid-game, and one turn is left to time out (SKIP_TIMEOUT=1 skips that wait).
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runnerImport } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const load = async (file) => (await runnerImport(join(root, file), { root, configFile: false, logLevel: 'error' })).module
const engine = await load('src/engine/index.ts')
const { getMap } = await load('src/maps/index.ts')
const map = getMap('ukraine')

const state = mkdtempSync(join(tmpdir(), 'conquest-smoke-'))
const dist = join(root, 'dist')
const placeholder = !existsSync(join(dist, 'index.html'))
if (placeholder) {
  mkdirSync(dist, { recursive: true })
  writeFileSync(join(dist, 'index.html'), '<!doctype html><title>Conquest</title>')
}

const port = await new Promise((resolve) => {
  const probe = createServer().listen(0, '127.0.0.1', () => {
    const { port } = probe.address()
    probe.close(() => resolve(port))
  })
})
const http = `http://127.0.0.1:${port}`
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

let wrangler = null
let log = ''
const sockets = []

async function startWrangler() {
  const args = ['dev', '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', '0', '--persist-to', state]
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
    if (await fetch(`${http}/api/ping`).then((r) => r.status === 404, () => false)) return
    await sleep(250)
  }
  throw new Error('wrangler did not start')
}

async function stopWrangler() {
  if (!wrangler) return
  const child = wrangler
  wrangler = null
  const signal = (name) => {
    try {
      process.kill(-child.pid, name)
      return true
    } catch {
      return false // the whole group is gone
    }
  }
  signal('SIGTERM')
  for (let i = 0; i < 40 && signal(0); i++) await sleep(100)
  signal('SIGKILL')
}

class Client {
  inbox = []
  room = null
  constructor(path) {
    this.ws = new WebSocket(`ws://127.0.0.1:${port}${path}`)
    sockets.push(this.ws)
    this.opened = new Promise((resolve, reject) => {
      this.ws.onopen = resolve
      this.ws.onerror = () => reject(new Error(`cannot open ${path}`))
    })
    this.closed = new Promise((resolve) => (this.ws.onclose = (e) => resolve(e.code)))
    this.ws.onmessage = (e) => {
      const msg = JSON.parse(e.data)
      assert(!e.data.includes('secret'), 'a token was sent to a client')
      if (msg.t === 'room') this.room = msg.room
      this.inbox.push(msg)
    }
  }
  send(msg) {
    this.ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg))
  }
  /** The first unread message that matches; earlier ones are dropped. */
  async next(match, ms = 5000) {
    const until = Date.now() + ms
    while (Date.now() < until) {
      while (this.inbox.length) {
        const msg = this.inbox.shift()
        if (match(msg)) return msg
      }
      await sleep(5)
    }
    throw new Error('timed out waiting for a message')
  }
  error(code) {
    return this.next((m) => m.t === 'error' && m.code === code)
  }
  atVersion(version, ms) {
    return this.next((m) => m.t === 'room' && m.room.version >= version, ms)
  }
}

async function connect(path, first) {
  const client = new Client(path)
  await client.opened
  if (first) client.send(first)
  return client
}
const enter = (code, who) => connect(`/api/rooms/${code}/ws`, { t: 'hello', token: `secret-token-${who}`, profile: { nick: who, avatar: 1 } })
const isRoom = (m) => m.t === 'room'

function chooseAction(view) {
  if (view.phase === 'draw') return { t: 'pickCard', index: 0 }
  if (view.phase === 'maneuver') return { t: 'skipManeuver' }
  if (view.phase === 'reinforce') return { t: 'reinforce', placements: engine.autoPlacements(map, view, view.you) }
  for (const [from, cell] of Object.entries(view.cells)) {
    if (cell.owner !== view.you) continue
    const to = engine.attackTargets(map, view, from).find((id) => engine.attackDice(view, from) > engine.defenseDice(view, id))
    if (to) return { t: 'attack', from, to }
  }
  return { t: 'endAttack' }
}

/** Plays up to `steps` actions; returns how many were played. */
async function play(players, steps) {
  let played = 0
  while (played < steps && players[0].room.status === 'playing') {
    const mover = players[players[0].room.view.current]
    const version = mover.room.version
    mover.send({ t: 'action', version, action: chooseAction(mover.room.view) })
    for (const p of players) await p.atVersion(version + 1)
    played++
  }
  return played
}

const step = (text) => console.log(`ok  ${text}`)

async function main() {
  await startWrangler()
  const page = await fetch(`${http}/r/ABC234`)
  assert.equal(page.status, 200)
  assert.match(await page.text(), /<title>/)
  step('SPA fallback serves the invite page')

  const create = (mapId) => fetch(`${http}/api/rooms`, { method: 'POST', body: JSON.stringify({ mapId }) })
  assert.equal((await create('mars')).status, 400)
  const { code } = await (await create('ukraine')).json()
  assert.match(code, /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/)
  await (await connect('/api/rooms/ZZZZZZ/ws')).error('not_found')
  step(`room ${code} created; unknown code is not_found`)

  const firstTab = await enter(code, 'ann')
  assert.equal((await firstTab.next(isRoom)).room.status, 'waiting')
  const ann = await enter(code, 'ann')
  await firstTab.error('replaced')
  assert.equal(await firstTab.closed, 4000)
  const again = (await ann.next(isRoom)).room
  assert.deepEqual([again.seat, again.status, again.players[1]], [0, 'waiting', null])
  step('a second tab of the creator takes the same seat and replaces the first')

  const bob = await enter(code, 'bob')
  for (const p of [ann, bob]) await p.next((m) => isRoom(m) && m.room.status === 'playing')
  const eve = await enter(code, 'eve')
  await eve.error('full')
  assert.equal(await eve.closed, 4001)
  step('game started; a third visitor is full')

  bob.send('garbage')
  await bob.error('bad_message')
  bob.send({ t: 'rematch', pad: 'x'.repeat(5000) })
  await bob.error('bad_message')
  ann.send({ t: 'emote', emote: 'hi' })
  assert.equal((await bob.next((m) => m.t === 'emote')).from, 0)

  const mover = [ann, bob][ann.room.view.current]
  const tap = { t: 'action', version: mover.room.version, action: chooseAction(mover.room.view) }
  mover.send(tap)
  mover.send(tap)
  await mover.error('stale')
  for (const p of [ann, bob]) await p.atVersion(tap.version).catch(() => {})
  await sleep(100)
  assert.equal(mover.room.version, tap.version + 1)
  step('malformed input, emote and double tap handled')

  await play([ann, bob], 6)
  const before = ann.room
  assert.equal(before.status, 'playing')
  await stopWrangler()
  await startWrangler()
  const ann2 = await enter(code, 'ann')
  const bob2 = await enter(code, 'bob')
  const players = [ann2, bob2]
  for (const p of players) await p.next((m) => isRoom(m) && m.room.players.every((x) => x.online))
  assert.deepEqual(
    [ann2.room.version, ann2.room.deadline, ann2.room.view],
    [before.version, before.deadline, before.view],
  )
  step(`restarted wrangler; the game continues at version ${before.version}`)

  if (process.env.SKIP_TIMEOUT) console.log('--  turn timeout skipped')
  else {
    const slow = ann2.room.view.current
    const wait = ann2.room.deadline - ann2.room.now
    console.log(`    waiting ${Math.ceil(wait / 1000)} s for the turn to time out`)
    for (const p of players) {
      const msg = await p.atVersion(before.version + 1, wait + 10_000)
      assert.notEqual(msg.room.view.current, slow)
      assert(msg.events.some((e) => e.t === 'turn'))
    }
    step('the alarm finished the turn and both players got it')
  }

  const played = await play(players, 2000)
  for (const p of players) assert.equal(p.room.status, 'over')
  step(`game over after ${played} more actions: winner ${ann2.room.view.winner} (${ann2.room.view.endReason})`)

  const first = ann2.room.view.first
  ann2.send({ t: 'rematch' })
  await bob2.next((m) => isRoom(m) && m.room.rematch[0])
  bob2.send({ t: 'rematch' })
  for (const p of players) await p.next((m) => isRoom(m) && m.room.status === 'playing')
  assert.notEqual(ann2.room.view.first, first)
  step('rematch started, the other player first')

  bob2.ws.close()
  await ann2.next((m) => isRoom(m) && m.room.players[1].online === false)
  step('the opponent disconnecting is reported')

  const waiting = await connect('/api/queue/ws?map=any', { token: 'secret-token-q1' })
  const older = await connect('/api/queue/ws?map=ukraine', { token: 'secret-token-q1' })
  await waiting.error('replaced')
  const partner = await connect('/api/queue/ws?map=any', { token: 'secret-token-q2' })
  const matched = (m) => m.t === 'matched'
  const [a, b] = [await older.next(matched), await partner.next(matched)]
  assert.equal(a.code, b.code)
  const q1 = await enter(a.code, 'q1')
  const q2 = await enter(a.code, 'q2')
  for (const p of [q1, q2]) await p.next((m) => isRoom(m) && m.room.status === 'playing')
  step(`queue paired two players into room ${a.code}`)
}

let failed = false
try {
  await main()
  console.log('PASS')
} catch (error) {
  failed = true
  console.error(error)
  console.error(log.slice(-4000))
} finally {
  for (const ws of sockets) ws.close()
  await stopWrangler()
  rmSync(state, { recursive: true, force: true })
  if (placeholder) rmSync(dist, { recursive: true, force: true })
}
process.exit(failed ? 1 : 0)
