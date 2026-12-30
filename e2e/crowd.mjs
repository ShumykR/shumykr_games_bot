/**
 * A rehearsal of a full evening: ROOMS bears ridden by two each, while others keep opening rooms of the other games.
 * Plain sockets against the real server on this machine; it says how late the news came and what an hour of it costs.
 * node e2e/crowd.mjs [rooms] [seconds] [riders in a room]   (needs a built dist)
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const [ROOMS, SECONDS, RIDERS] = [10, 40, 2].map((d, i) => Number(process.argv[2 + i] ?? d))
const root = join(import.meta.dirname, '..')
const port = 20_000 + Math.floor(Math.random() * 20_000)
const base = `http://127.0.0.1:${port}`
const state = mkdtempSync(join(tmpdir(), 'crowd-'))
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const server = spawn(join(root, 'node_modules/.bin/wrangler'), ['dev', '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', '0', '--persist-to', state], {
  cwd: root, detached: true, stdio: 'ignore', env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: 'true' },
})
/** Seconds of processor used so far by the server and what it started. */
function cpu() {
  let ticks = 0
  for (const pid of readdirSync('/proc').filter((p) => /^\d+$/.test(p))) {
    try {
      const f = readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' ')
      if (Number(f[2]) === server.pid) ticks += Number(f[11]) + Number(f[12])
    } catch {} // It has just ended.
  }
  return ticks / 100
}

let sent = 0
function join_(game, code, name) {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/api/${game}rooms/${code}/ws`)
  const first = new Promise((resolve, reject) => {
    ws.addEventListener('message', (e) => resolve(JSON.parse(e.data)), { once: true })
    ws.addEventListener('error', () => reject(new Error(`${game} socket failed`)))
  })
  ws.addEventListener('open', () => ws.send(JSON.stringify({ t: 'hello', token: `crowd-${name}-${Math.random().toString(36).slice(2)}-token`, profile: { nick: name, avatar: 0 } })))
  return { ws, first }
}
const make = async (game) => {
  const response = await fetch(`${base}/api/${game}rooms`, { method: 'POST', body: JSON.stringify({ mapId: 'ukraine' }) })
  assert.equal(response.status, 200, `a room of ${game || 'conquest'}`)
  return (await response.json()).code
}
const part = (list, share) => Math.round([...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * share))])
const line = (list) => `half ${part(list, 0.5)} ms, 95% ${part(list, 0.95)} ms, worst ${part(list, 1)} ms`

try {
  for (let i = 0; ; i++) {
    if (await fetch(`${base}/api/status`).then((r) => r.ok, () => false)) break
    assert.ok(i < 240, 'the server starts')
    await wait(250)
  }
  const gaps = []
  const trips = []
  const doors = []
  const riders = []
  for (let r = 0; r < ROOMS; r++) {
    const code = await make('bear/')
    const crew = []
    for (let i = 0; i < RIDERS; i++) {
      const { ws, first } = join_('bear/', code, `R${r}-${i}`)
      assert.equal((await first).t, 'room')
      const rider = { ws, at: new Map(), n: 0, last: 0, d: 0, room: r }
      ws.addEventListener('message', (e) => {
        const m = JSON.parse(e.data)
        if (m.t !== 'ride') return
        const now = performance.now()
        if (rider.last) gaps.push(now - rider.last)
        rider.last = now
        rider.d = m.ride.d
        const asked = rider.at.get(m.ack)
        if (asked) trips.push(now - asked - m.age)
      })
      crew.push(rider)
    }
    crew[0].ws.send(JSON.stringify({ t: 'start' }))
    riders.push(...crew)
  }
  const from = { cpu: cpu(), at: performance.now() }
  const pulling = riders.map((rider) =>
    setInterval(() => {
      rider.at.set(++rider.n, performance.now())
      rider.ws.send(JSON.stringify({ t: 'pull', n: rider.n, pull: { foot: 0.7, hand: 0, body: 0 } }))
      sent++
    }, 100),
  )
  // Meanwhile others come to the other games.
  const games = ['', 'phone/', 'sub/']
  for (let i = 0; performance.now() - from.at < SECONDS * 1000; i++) {
    const at = performance.now()
    const { ws, first } = join_(games[i % 3], await make(games[i % 3]), `guest${i}`)
    await first
    doors.push(performance.now() - at)
    ws.close()
    await wait(3000)
  }
  const seconds = (performance.now() - from.at) / 1000
  const used = (cpu() - from.cpu) / seconds
  pulling.forEach(clearInterval)
  riders.forEach(({ ws }) => ws.close())
  const people = riders.length
  console.log(`${ROOMS} rooms, ${people} riders, ${Math.round(seconds)} s; the slowest bear at ${Math.round(Math.min(...riders.map((r) => r.d)))} m`)
  console.log(`news every 100 ms came: ${line(gaps)}`)
  console.log(`there and back:         ${line(trips)}`)
  console.log(`another game opened:    ${line(doors)}`)
  console.log(`processor of the server: ${(used * 100).toFixed(0)}% of one core, ${((used * 100) / ROOMS).toFixed(1)}% a room`)
  console.log(`an hour of this: ${Math.round((ROOMS * 3600 * 128) / 1000)} GB-s, ${Math.round(((sent / seconds) * 3600) / 20)} requests (20 messages each)`)
  assert.ok(gaps.length > ROOMS * RIDERS * SECONDS * 8, 'nobody was left without news')
  assert.ok(part(gaps, 0.95) < 200, 'the news is even')

  let refused = false
  for (let i = 0; i < 40 && !refused; i++) refused = (await fetch(`${base}/api/bear/rooms`, { method: 'POST' })).status === 429
  assert.ok(refused, 'one address cannot make rooms without end')
  console.log('PASS, and room making is limited')
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  try {
    process.kill(-server.pid, 'SIGKILL')
  } catch {}
  await wait(300)
  rmSync(state, { recursive: true, force: true })
  process.exit()
}
