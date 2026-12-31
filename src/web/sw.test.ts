import { beforeEach, describe, expect, it } from 'vitest'
import template from './sw.js?raw'

const ORIGIN = 'https://game.example'
const PRECACHE = ['/', '/assets/app-1.js', '/icons/icon-192.png']

type Handler = (event: any) => void

/** Runs the worker against an in-memory cache and a switchable network. */
function load(version = 'v2') {
  const stores = new Map<string, Map<string, Response>>()
  const path = (r: string | Request) => new URL(typeof r === 'string' ? r : r.url, ORIGIN).pathname
  const net = { online: true, asked: [] as string[] }
  const fetcher = async (r: string | Request) => {
    net.asked.push(path(r))
    if (!net.online) throw new TypeError('offline')
    return new Response(`net ${path(r)}`)
  }
  const open = async (name: string) => {
    const store = stores.get(name) ?? stores.set(name, new Map()).get(name)!
    return {
      put: async (r: Request, response: Response) => void store.set(path(r), response),
      match: async (r: string | Request) => store.get(path(r))?.clone(),
      addAll: async (all: Request[]) => {
        for (const r of all) store.set(path(r), await fetcher(r))
      },
    }
  }
  const caches = { open, keys: async () => [...stores.keys()], delete: async (name: string) => stores.delete(name) }
  const handlers: Record<string, Handler> = {}
  const self = {
    location: { origin: ORIGIN },
    clients: { claimed: false, claim: async () => void (self.clients.claimed = true) },
    skipped: false,
    skipWaiting: () => void (self.skipped = true),
    addEventListener: (type: string, handler: Handler) => (handlers[type] = handler),
  }
  // Relative URLs are resolved by a real worker's Request; Node's needs the origin.
  class Req extends Request {
    constructor(url: string, init?: RequestInit) {
      super(new URL(url, ORIGIN), init)
    }
  }
  new Function('self', 'caches', 'fetch', 'Request', template.replace('__VERSION__', version).replace('__PRECACHE__', JSON.stringify(PRECACHE)).replace('__WHEN_OPENED__', JSON.stringify(['/assets/CrowdApp-1.js'])))(self, caches, fetcher, Req)

  const lifecycle = async (type: 'install' | 'activate') => {
    let work: Promise<unknown> = Promise.resolve()
    handlers[type]({ waitUntil: (p: Promise<unknown>) => (work = p) })
    await work
  }
  /** The worker's answer, or null when it leaves the request to the browser. */
  const request = async (url: string, { method = 'GET', mode = 'cors' } = {}) => {
    let answer: Promise<Response> | null = null
    handlers.fetch({ request: { url: new URL(url, ORIGIN).href, method, mode }, respondWith: (r: Promise<Response>) => (answer = r) })
    return answer ? (await (answer as Promise<Response>)).text() : null
  }
  return { stores, net, self, lifecycle, request }
}

describe('service worker', () => {
  let sw: ReturnType<typeof load>

  it('keeps the heavy files of a game once it has been opened', async () => {
    const one = load()
    await one.lifecycle('install')
    expect(one.net.asked).not.toContain('/assets/CrowdApp-1.js')
    expect(await one.request('/assets/CrowdApp-1.js')).toBe('net /assets/CrowdApp-1.js')
    one.net.online = false
    expect(await one.request('/assets/CrowdApp-1.js')).toBe('net /assets/CrowdApp-1.js')
  })
  beforeEach(async () => {
    sw = load()
    await sw.lifecycle('install')
    sw.net.asked = []
  })

  it('serves precached files without the network', async () => {
    sw.net.online = false
    expect(await sw.request('/assets/app-1.js')).toBe('net /assets/app-1.js')
    expect(sw.net.asked).toEqual([])
  })

  it('asks the network first for a page, so a new deployment is seen', async () => {
    expect(await sw.request('/r/ABC', { mode: 'navigate' })).toBe('net /r/ABC')
  })

  it('falls back to the cached shell for any page when offline', async () => {
    sw.net.online = false
    expect(await sw.request('/r/ABC', { mode: 'navigate' })).toBe('net /')
    expect(await sw.request('/bot?map=usa', { mode: 'navigate' })).toBe('net /')
  })

  it('never touches the API, other origins or writes', async () => {
    expect(await sw.request('/api/rooms/ABC')).toBeNull()
    expect(await sw.request('/api/rooms/ABC', { mode: 'navigate' })).toBeNull()
    expect(await sw.request('https://elsewhere.example/a.js')).toBeNull()
    expect(await sw.request('/', { method: 'POST' })).toBeNull()
  })

  it('leaves files it did not precache to the browser', async () => {
    expect(await sw.request('/og.png')).toBeNull()
  })

  it('waits for the next start and then drops old versions only', async () => {
    sw.stores.set('conquest-v1', new Map())
    sw.stores.set('unrelated', new Map())
    await sw.lifecycle('activate')
    expect([...sw.stores.keys()].sort()).toEqual(['conquest-v2', 'unrelated'])
    expect(sw.self.skipped).toBe(false)
  })
})
