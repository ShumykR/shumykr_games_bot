// Entry of the bundled simulator: the coordinator, and (with --worker) one of its processes.
import { fork } from 'node:child_process'
import { availableParallelism } from 'node:os'
import { parseArgs } from 'node:util'
import { getMap, MAP_IDS } from '../../src/maps'
import type { MapId } from '../../src/engine'
import { playGame, type GameRecord } from './game'
import { formatReport, summarize } from './report'

const CHUNK = 20

interface Job {
  mapId: MapId
  seed: number
  from: number
  to: number
}

/** Seed of one game: depends only on the base seed, the map and the game number. */
function gameSeed(seed: number, mapId: string, game: number): number {
  let hash = 2166136261
  for (const char of `${seed}:${mapId}:${game}`) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  return hash >>> 0
}

function work() {
  process.on('message', ({ mapId, seed, from, to }: Job) => {
    const map = getMap(mapId)
    const records = Array.from({ length: to - from }, (_, i) => playGame(map, gameSeed(seed, mapId, from + i)))
    process.send!({ from, records })
  })
}

function simulate(mapId: MapId, games: number, seed: number, workers: number): Promise<GameRecord[]> {
  const records: GameRecord[] = new Array(games)
  let next = 0
  let done = 0
  return new Promise((resolve, reject) => {
    const children = Array.from({ length: Math.min(workers, Math.ceil(games / CHUNK)) }, () =>
      fork(process.argv[1], ['--worker']),
    )
    const give = (child: (typeof children)[number]) => {
      if (next >= games) return
      child.send({ mapId, seed, from: next, to: Math.min(next + CHUNK, games) } satisfies Job)
      next += CHUNK
    }
    for (const child of children) {
      child.on('message', (result: { from: number; records: GameRecord[] }) => {
        records.splice(result.from, result.records.length, ...result.records)
        done += result.records.length
        if (done < games) return give(child)
        for (const c of children) c.kill()
        resolve(records)
      })
      child.on('exit', (code) => {
        if (done < games && code !== null) {
          for (const c of children) c.kill()
          reject(new Error(`worker exited with code ${code}`))
        }
      })
      give(child)
    }
  })
}

function positive(text: string, name: string): number {
  const value = Number(text)
  if (!Number.isInteger(value) || value < 1) throw new Error(`--${name} must be a positive integer`)
  return value
}

async function coordinate() {
  const { values } = parseArgs({
    options: {
      map: { type: 'string', default: 'all' },
      games: { type: 'string', default: '2000' },
      seed: { type: 'string', default: '1' },
      workers: { type: 'string' },
    },
  })
  const ids = values.map === 'all' ? MAP_IDS : [values.map as MapId]
  const games = positive(values.games, 'games')
  const seed = positive(values.seed, 'seed')
  const cores = availableParallelism()
  const workers = Math.min(cores, values.workers ? positive(values.workers, 'workers') : cores)

  for (const id of ids) {
    const map = getMap(id)
    const start = Date.now()
    const records = await simulate(id, games, seed, workers)
    console.log(formatReport(map, summarize(records)))
    console.log(`\n(seed ${seed}, ${workers} workers, ${((Date.now() - start) / 1000).toFixed(1)} s)\n`)
  }
}

if (process.argv.includes('--worker')) work()
else await coordinate()
