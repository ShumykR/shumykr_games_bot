// The same for submarines: npm run simulate:sub -- [--games 400] [--a wolf] [--b wolf] [--seed 1]
// The game code is bundled first, so that plain Node can run it at full speed.
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
// One directory per run: runs for several maps may be going at once.
const cache = `${root}node_modules/.cache`
mkdirSync(cache, { recursive: true })
const outDir = mkdtempSync(`${cache}/simulate-sub-`)

await build({
  root,
  configFile: false,
  logLevel: 'error',
  build: {
    ssr: 'scripts/sim/sub.ts',
    outDir,
    target: 'node22',
    rolldownOptions: { output: { entryFileNames: 'main.mjs' } },
  },
})

const run = spawnSync(process.execPath, [`${outDir}/main.mjs`, ...process.argv.slice(2)], { stdio: 'inherit' })
rmSync(outDir, { recursive: true, force: true })
process.exit(run.status ?? 1)
