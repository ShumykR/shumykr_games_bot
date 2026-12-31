/** The Telegram bot: answers /start with buttons that open the game or call a friend, and hears the buttons of invitations. */
import { GAMES } from '../shared/games'
import type { BotInfo, Friend } from '../shared/protocol'
import { callTelegram } from './botApi'
import { hubOf, type Env } from './env'
import type { ArenaInvited } from './HubDO'
import { sameText, webhookSecret } from './initData'

import type { PartyId } from './PartyInvites'
const INFO_KEPT_MS = 10 * 60 * 1000
/** After a failure: visitors must not turn into a stream of requests to Telegram. */
const RETRY_MS = 30 * 1000
const MAX_UPDATE_BYTES = 256 * 1024
const FRIENDS_SHOWN = 6

interface Update {
  message?: { chat?: { id?: unknown; type?: unknown }; text?: unknown; write_access_allowed?: unknown }
  callback_query?: { id?: unknown; from?: { id?: unknown }; data?: unknown; message?: { message_id?: unknown } }
  my_chat_member?: { chat?: { id?: unknown; type?: unknown }; new_chat_member?: { status?: unknown } }
}

type Button = { text: string; web_app: { url: string } } | { text: string; callback_data: string }

const press = (text: string, data: string): Button => ({ text, callback_data: data })
const open = (text: string, url: string): Button => ({ text, web_app: { url } })
/** Two buttons in a row: names stay readable on a small phone. */
const pairs = (buttons: Button[]) => buttons.flatMap((_, i) => (i % 2 ? [] : [buttons.slice(i, i + 2)]))
const say = (text: string, keyboard: Button[][]) => ({ text, reply_markup: { inline_keyboard: keyboard } })

/** Every game, and whom to call. The game for a friend is chosen next, so that more games do not crowd the menu. */
const menu = (origin: string, friends: Friend[]) =>
  say(`${GAMES.map((g) => `${g.emoji} ${g.name} — ${g.about.uk}`).join('\n')}\n\nОберіть гру або друга, якого покликати.`, [
    ...pairs(GAMES.map((g) => open(`${g.emoji} ${g.name}`, 'path' in g.home ? origin + g.home.path : g.home.url))),
    ...pairs(friends.slice(0, FRIENDS_SHOWN).map((f) => press(`👤 ${f.nick}`, `f:${f.ref}`))),
    [press('➕ Новий друг', 'fnew')],
  ])

/** What to play with the friend, or with null, a new one. */
const choice = (origin: string, friend: Friend | null) =>
  say(friend ? `👤 ${friend.nick}: у що граємо?` : '➕ Новий друг: у що граємо?', [
    ...pairs(
      GAMES.map(({ emoji, name, call }) => {
        const target = friend ? call.friend + friend.ref : call.stranger
        return call.kind === 'page' ? open(`${emoji} ${name}`, origin + target) : press(`${emoji} ${name}`, target)
      }),
    ),
    [press('← Назад', 'menu')],
  ])

/** The games for a company, by the prefix of their links. */
const COMPANY: Record<string, { called: string; enter: string; path: string }> = {
  p_: { called: '📞 Вас кличуть у «Зламаний телефон»', enter: '📞 Прийняти виклик', path: '/phone' },
  s_: { called: '⚓ Вас кличуть у «Тихий хід»', enter: '⚓ На борт', path: '/sub' },
  b_: { called: '🐻 Вас кличуть до ведмедя на велосипед', enter: '🐻 На велосипед', path: '/bear' },
  c_: { called: '🎪 Вас кличуть у «Натовп на ярмарку»', enter: '🎪 На ярмарок', path: '/crowd' },
  k_: { called: '🚂 Вас кличуть у «Колію»', enter: '🚂 На потяг', path: '/rail' },
  z_: { called: '🍲 Вас кличуть на «Зламану кухню»', enter: '🍲 До плити', path: '/kitchen' },
}
/** The buttons that decline a call to them. */
const DECLINES: Record<string, PartyId | undefined> = { pn: 'phone', sn: 'sub', bn: 'bear', cn: 'crowd', kn: 'rail', zn: 'kitchen' }

/** The answer to an update: a Bot API call that Telegram makes from the webhook's response, or null. */
export function answer(update: Update, origin: string, friends: Friend[] = []): object | null {
  const { chat, text } = update.message ?? {}
  // A button that opens the game directly is allowed only in a private chat.
  if (chat?.type !== 'private' || typeof chat.id !== 'number' || typeof text !== 'string') return null
  const [, prefix, code] = /^\/start (p_|s_|b_|c_|k_|z_)?([A-Za-z0-9]{1,16})$/.exec(text) ?? []
  const room = code?.toUpperCase()
  const said = !room
    ? menu(origin, friends)
    : prefix
      ? say(`${COMPANY[prefix].called}! Натисніть кнопку, щоб приєднатися.`, [[open(COMPANY[prefix].enter, `${origin}${COMPANY[prefix].path}/r/${room}`)]])
      : say('⚔️ Вас кличуть на партію в Conquest! Натисніть кнопку, щоб приєднатися.', [[open('⚔️ Прийняти виклик', `${origin}/r/${room}`)]])
  return { method: 'sendMessage', chat_id: chat.id, ...said }
}

const ARENA_ANSWERS: Record<ArenaInvited, string | undefined> = {
  ok: undefined,
  again: 'Запрошення вже є в чаті',
  unavailable: 'Head Bash зараз недоступний',
  unknown: 'Цього друга вже немає у списку',
}
const GONE = 'Запрошення вже неактуальне'

/** A button of the menu or of an invitation. */
async function pressed(query: NonNullable<Update['callback_query']>, env: Env, origin: string): Promise<object | null> {
  const id = query.from?.id
  if (typeof query.id !== 'string' || typeof id !== 'number' || typeof query.data !== 'string') return null
  const reply = (text?: string) => ({ method: 'answerCallbackQuery', callback_query_id: query.id, ...(text ? { text } : {}) })
  const page = /^(?:menu|fnew|f:([A-Za-z0-9]{1,16}))$/.exec(query.data)
  if (page) {
    const friends = page[0] === 'fnew' ? [] : await hubOf(env).friends(id)
    const friend = page[1] ? friends.find((f) => f.ref === page[1]) : null
    if (friend === undefined) return reply(ARENA_ANSWERS.unknown)
    if (typeof query.message?.message_id !== 'number') return reply()
    // The buttons are only in private chats, whose id is the player's.
    const body = { chat_id: id, message_id: query.message.message_id, ...(page[0] === 'menu' ? menu(origin, friends) : choice(origin, friend)) }
    await callTelegram(env, { method: 'editMessageText', body })
    return reply()
  }
  const call = /^hb(?:new|:([A-Za-z0-9]{1,16}))$/.exec(query.data)
  if (call) {
    const bot = await botInfo(env)
    return reply(ARENA_ANSWERS[bot ? await hubOf(env).arenaInvite(id, call[1] ?? null, bot.username) : 'unavailable'])
  }
  const [, action, value] = /^(no|bl|ub|hn|hx|pn|sn|bn|cn|kn|zn):([A-Za-z0-9]{1,16})$/.exec(query.data) ?? []
  const message = query.message?.message_id
  if (!action) return reply()
  if (action === 'no') return reply((await hubOf(env).decline(id, value)) ? undefined : GONE)
  const company = DECLINES[action]
  if (company) return reply((await hubOf(env).partyDecline(company, id, value)) ? undefined : GONE)
  if (action === 'hn') return reply((await hubOf(env).arenaDecline(id, value)) ? undefined : GONE)
  if (action === 'hx') return reply((await hubOf(env).arenaCancel(id, value)) ? undefined : GONE)
  if (typeof message === 'number') await hubOf(env).block(id, value, action === 'bl', message)
  return reply()
}

async function respond(update: Update, env: Env, origin: string): Promise<object | null> {
  if (update.callback_query) return pressed(update.callback_query, env, origin)
  const member = update.my_chat_member
  if (member) {
    // The player has blocked the bot, or let it back.
    if (member.chat?.type === 'private' && typeof member.chat.id === 'number') await hubOf(env).setCanWrite(member.chat.id, member.new_chat_member?.status === 'member')
    return null
  }
  const { chat, write_access_allowed: allowed } = update.message ?? {}
  if (allowed) {
    // Permission given in a Mini App, also in Head Bash.
    if (chat?.type === 'private' && typeof chat.id === 'number') await hubOf(env).setCanWrite(chat.id, true)
    return null
  }
  if (!answer(update, origin)) return null
  // Without the hub the game still opens. Whoever writes to the bot lets it write back.
  let friends: Friend[] = []
  try {
    friends = await hubOf(env).friends(update.message!.chat!.id as number, true)
  } catch (error) {
    console.error('no friends for /start', error)
  }
  return answer(update, origin, friends)
}

export async function webhook(request: Request, env: Env, origin: string): Promise<Response> {
  const token = env.TELEGRAM_BOT_TOKEN
  if (!token) return new Response('no bot', { status: 404 })
  const given = request.headers.get('x-telegram-bot-api-secret-token') ?? ''
  if (!sameText(given, await webhookSecret(token))) return new Response('forbidden', { status: 403 })
  if (Number(request.headers.get('content-length') ?? 0) > MAX_UPDATE_BYTES) return new Response('ok')
  // Anything but a 2xx makes Telegram send the same update again.
  try {
    const reply = await respond((await request.json()) as Update, env, origin)
    return reply ? Response.json(reply) : new Response('ok')
  } catch {
    return new Response('ok')
  }
}

let known: { info: BotInfo | null; until: number } | null = null

/** The bot's name for invitation links; null without a bot or if Telegram does not answer. */
export async function botInfo(env: Env): Promise<BotInfo | null> {
  if (!env.TELEGRAM_BOT_TOKEN) return null
  if (known && Date.now() < known.until) return known.info
  const { result } = (await callTelegram(env, { method: 'getMe', body: {} })) as { result?: { username?: string; has_main_web_app?: boolean } }
  // Without an answer invitations fall back to the plain link.
  const info = result?.username ? { username: result.username, mainApp: result.has_main_web_app === true } : null
  known = { info, until: Date.now() + (info ? INFO_KEPT_MS : RETRY_MS) }
  return info
}
