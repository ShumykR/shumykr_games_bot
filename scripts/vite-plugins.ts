/** Build steps for installing and offline use. */
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import type { Plugin } from 'vite'

/** Every browser that can run the game reads woff2, so the older .woff copies are not shipped. */
export function woff2Only(): Plugin {
  return {
    name: 'woff2-only',
    enforce: 'pre',
    transform(code, id) {
      if (!id.includes('@fontsource') || !id.split('?')[0].endsWith('.css')) return
      return code.replace(/,\s*url\([^)]*\.woff\)\s*format\(['"]woff['"]\)/g, '')
    },
  }
}

/** Link previews are not part of the app, and the worker cannot precache itself. */
const NOT_PRECACHED = ['sw.js', 'og.png']
/** The crowd and the kitchen work offline, but their 3D is heavy: the worker keeps these files when the game is opened. */
const WHEN_OPENED = /^assets\/(CrowdApp|KitchenApp|three|unbounded|nunito-sans|yeseva-one|alegreya-sans)[.-]/
/** The bear needs the network anyway: only those who open it load it. */
const ONLINE_ONLY = /^assets\/(BearApp|dela-gothic-one|fira-sans-condensed)-/

/** Writes dist/sw.js from src/web/sw.js with the list of built files and a version made of their contents. */
export function serviceWorker(): Plugin {
  let out = ''
  let root = ''
  return {
    name: 'service-worker',
    apply: 'build',
    configResolved(config) {
      root = config.root
      out = join(config.root, config.build.outDir)
    },
    closeBundle() {
      const files = readdirSync(out, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => relative(out, join(entry.parentPath, entry.name)).split(sep).join('/'))
        .filter((file) => !NOT_PRECACHED.includes(file) && !ONLINE_ONLY.test(file))
        .sort()
      const later = files.filter((file) => WHEN_OPENED.test(file))
      const first = files.filter((file) => !later.includes(file))
      const template = readFileSync(join(root, 'src/web/sw.js'), 'utf8')
      const hash = createHash('sha256').update(template).update(later.join())
      for (const file of first) hash.update(file).update(readFileSync(join(out, file)))
      // The page is precached as '/': the asset server redirects /index.html there.
      const urls = (list: string[]) => JSON.stringify(list.map((file) => (file === 'index.html' ? '/' : `/${file}`)))
      const worker = template.replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__PRECACHE__', urls(first)).replace('__WHEN_OPENED__', urls(later))
      writeFileSync(join(out, 'sw.js'), worker)
    },
  }
}
