/** The Worker: routes the API to Durable Objects, everything else to the built web app. */
import type { MapId } from '../engine'
import { ALL_MAP_IDS } from '../maps'
import { MAX_MESSAGE_BYTES, parseCreateRoom } from '../shared/validate'
import { botInfo, webhook } from './bot'
import type { Env } from './env'
import { withAbsolutePreview } from './preview'
import { createRoom } from './RoomDO'

export { QueueDO } from './QueueDO'
export { RoomDO } from './RoomDO'

const ROOM_SOCKET = /^\/api\/rooms\/([A-Za-z0-9]{1,16})\/ws$/
const ROOM_INFO = /^\/api\/rooms\/([A-Za-z0-9]{1,16})$/
const QUEUE_SOCKET = '/api/queue/ws'

const status = (code: number, text: string) => new Response(text, { status: code })

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url)
    // wrangler.jsonc sends only the API and the two pages people share (/ and /r/CODE) here first.
    if (!url.pathname.startsWith('/api/')) return withAbsolutePreview(await env.ASSETS.fetch(request), url.origin)

    if (url.pathname === '/api/rooms' && request.method === 'POST') {
      if (Number(request.headers.get('content-length') ?? 0) > MAX_MESSAGE_BYTES) return status(413, 'too large')
      const body = parseCreateRoom(await request.text(), ALL_MAP_IDS)
      return body ? Response.json({ code: await createRoom(env, body.mapId) }) : status(400, 'bad request')
    }

    if (url.pathname === '/api/telegram/webhook' && request.method === 'POST') return webhook(request, env, url.origin)
    if (url.pathname === '/api/telegram/bot' && request.method === 'GET') {
      const bot = await botInfo(env)
      return bot ? Response.json(bot) : status(404, 'no bot')
    }

    const info = request.method === 'GET' ? ROOM_INFO.exec(url.pathname) : null
    if (info) {
      const found = await env.ROOMS.get(env.ROOMS.idFromName(info[1].toUpperCase())).info()
      return found ? Response.json(found, { headers: { 'cache-control': 'no-store' } }) : status(404, 'not found')
    }

    const room = ROOM_SOCKET.exec(url.pathname)
    if (!room && url.pathname !== QUEUE_SOCKET) return status(404, 'not found')
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return status(426, 'expected a websocket')

    // An unknown code still gets a socket: the browser can only read the reason from a message.
    if (room) return env.ROOMS.get(env.ROOMS.idFromName(room[1].toUpperCase())).fetch(request)

    const map = url.searchParams.get('map') ?? 'any'
    if (map !== 'any' && !ALL_MAP_IDS.includes(map as MapId)) return status(400, 'unknown map')
    return env.QUEUE.get(env.QUEUE.idFromName('queue')).fetch(request)
  },
} satisfies ExportedHandler<Env>
