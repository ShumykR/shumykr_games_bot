/** The Worker: routes the API to Durable Objects, everything else to the built web app. */
import type { MapId } from '../engine'
import { sendAlbum } from './album'
import { ALL_MAP_IDS } from '../maps'
import { MAX_MESSAGE_BYTES, parseCreateRoom, parseFriends, parseInvite } from '../shared/validate'
import { botInfo, webhook } from './bot'
import { hubOf, partyRooms, type Env } from './env'
import { telegramUser } from './initData'
import { mayMakeRoom, TOO_MANY } from './limits'
import { createPartyRoom } from './PartyRoomDO'
import type { PartyId } from './PartyInvites'
import { withAbsolutePreview } from './preview'
import { createRoom } from './RoomDO'

export { BearRoomDO } from './BearRoomDO'
export { RailRoomDO } from './RailRoomDO'
export { CrowdRoomDO } from './CrowdRoomDO'
export { HubDO } from './HubDO'
export { KitchenRoomDO } from './KitchenRoomDO'
export { PhoneRoomDO } from './PhoneRoomDO'
export { QueueDO } from './QueueDO'
export { RoomDO } from './RoomDO'
export { SubRoomDO } from './SubRoomDO'

const ROOM_SOCKET = /^\/api\/rooms\/([A-Za-z0-9]{1,16})\/ws$/
const ROOM_INFO = /^\/api\/rooms\/([A-Za-z0-9]{1,16})$/
const QUEUE_SOCKET = '/api/queue/ws'
/** The games for a company: their rooms, sockets and calls have the same addresses. */
const PARTY_CALL = /^\/api\/(phone|sub|bear|crowd|rail|kitchen)\/(rooms|invite)$/
const PARTY_SOCKET = /^\/api\/(phone|sub|bear|crowd|rail|kitchen)\/rooms\/([A-Za-z0-9]{1,16})\/ws$/

const status = (code: number, text: string) => new Response(text, { status: code })

/** The player's friends, and calling one of them. Only for those Telegram vouches for. */
async function friends(request: Request, env: Env, url: URL): Promise<Response> {
  if (Number(request.headers.get('content-length') ?? 0) > MAX_MESSAGE_BYTES) return status(413, 'too large')
  const raw = await request.text()
  const party = PARTY_CALL.exec(url.pathname)?.[1] as PartyId | undefined
  const invite = url.pathname === '/api/friends' ? null : parseInvite(raw)
  const body = url.pathname === '/api/friends' ? parseFriends(raw) : invite
  // A room for a company is made before anyone is called into it.
  if (!body || (party && !invite?.code)) return status(400, 'bad request')
  const user = env.TELEGRAM_BOT_TOKEN ? await telegramUser(body.tg, env.TELEGRAM_BOT_TOKEN, Date.now()) : null
  if (!user) return status(401, 'unknown player')
  if (invite) {
    const hub = hubOf(env)
    const invited = party ? await hub.partyInvite(party, user.id, invite.friend, invite.code!, url.origin) : await hub.invite(user.id, invite.friend, invite.code, url.origin)
    return invited ? Response.json(invited) : status(404, 'not found')
  }
  // Launch data is as old as the launch: a permission given since then is only known to the app.
  const canWrite = user.canWrite || (body as { canWrite?: true }).canWrite || undefined
  return Response.json({ friends: await hubOf(env).friends(user.id, canWrite) })
}

export default {
  async fetch(request, env): Promise<Response> {
    try {
      return await route(request, env)
    } catch (error) {
      // Most likely the limits of the hosting are spent. The app tells the player so.
      console.error('request failed', error)
      return status(503, 'busy')
    }
  },
} satisfies ExportedHandler<Env>

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url)
  // wrangler.jsonc sends only the API and the two pages people share (/ and /r/CODE) here first.
  if (!url.pathname.startsWith('/api/')) return withAbsolutePreview(await env.ASSETS.fetch(request), url.origin)

  // Asked by an app that cannot connect: rooms are objects as the hub is, and fail together with it.
  if (url.pathname === '/api/status' && request.method === 'GET') {
    await hubOf(env).awake()
    return new Response('ok', { headers: { 'cache-control': 'no-store' } })
  }

  const making = request.method === 'POST' && (url.pathname === '/api/rooms' || PARTY_CALL.exec(url.pathname)?.[2] === 'rooms')
  if (making && !(await mayMakeRoom(request, env))) return status(429, TOO_MANY)

  if (url.pathname === '/api/rooms' && request.method === 'POST') {
    if (Number(request.headers.get('content-length') ?? 0) > MAX_MESSAGE_BYTES) return status(413, 'too large')
    const body = parseCreateRoom(await request.text(), ALL_MAP_IDS)
    return body ? Response.json({ code: await createRoom(env, body.mapId, true) }) : status(400, 'bad request')
  }

  const party = request.method === 'POST' ? PARTY_CALL.exec(url.pathname) : null
  if (party?.[2] === 'rooms') return Response.json({ code: await createPartyRoom(partyRooms(env, party[1] as PartyId)) })

  if (url.pathname === '/api/phone/album' && request.method === 'POST') return sendAlbum(request, env)

  if (party || ((url.pathname === '/api/friends' || url.pathname === '/api/invite') && request.method === 'POST')) return friends(request, env, url)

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

  const company = PARTY_SOCKET.exec(url.pathname)
  if (company) {
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return status(426, 'expected a websocket')
    const rooms = partyRooms(env, company[1] as PartyId)
    return rooms.get(rooms.idFromName(company[2].toUpperCase()) as never).fetch(request)
  }

  const room = ROOM_SOCKET.exec(url.pathname)
  if (!room && url.pathname !== QUEUE_SOCKET) return status(404, 'not found')
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return status(426, 'expected a websocket')

  // An unknown code still gets a socket: the browser can only read the reason from a message.
  if (room) return env.ROOMS.get(env.ROOMS.idFromName(room[1].toUpperCase())).fetch(request)

  const map = url.searchParams.get('map') ?? 'any'
  if (map !== 'any' && !ALL_MAP_IDS.includes(map as MapId)) return status(400, 'unknown map')
  return env.QUEUE.get(env.QUEUE.idFromName('queue')).fetch(request)
}
