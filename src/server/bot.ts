/** The Telegram bot: answers /start with buttons that open the game or call a friend, and hears the buttons of invitations. */
import type { BotInfo, Friend } from '../shared/protocol'
import { callTelegram } from './botApi'
import { hubOf, type Env } from './env'
import { sameText, webhookSecret } from './initData'

const INFO_KEPT_MS = 10 * 60 * 1000
/** After a failure: visitors must not turn into a stream of requests to Telegram. */
const RETRY_MS = 30 * 1000
const MAX_UPDATE_BYTES = 256 * 1024
const FRIENDS_SHOWN = 5

interface Update {
  message?: { chat?: { id?: unknown; type?: unknown }; text?: unknown }
  callback_query?: { id?: unknown; from?: { id?: unknown }; data?: unknown; message?: { message_id?: unknown } }
  my_chat_member?: { chat?: { id?: unknown; type?: unknown }; new_chat_member?: { status?: unknown } }
}

/** The answer to an update: a Bot API call that Telegram makes from the webhook's response, or null. */
export function answer(update: Update, origin: string, friends: Friend[] = []): object | null {
  const { chat, text } = update.message ?? {}
  // A button that opens the game directly is allowed only in a private chat.
  if (chat?.type !== 'private' || typeof chat.id !== 'number' || typeof text !== 'string') return null
  const open = (label: string, path: string) => ({ text: label, web_app: { url: origin + path } })
  const code = /^\/start ([A-Za-z0-9]{1,16})$/.exec(text)?.[1].toUpperCase()
  return {
    method: 'sendMessage',
    chat_id: chat.id,
    text: code
      ? '⚔️ Вас кличуть на партію в Conquest! Натисніть кнопку, щоб приєднатися.'
      : '🗺️ Conquest — покрокова стратегія на двох.\n\nЗахоплюйте мапу кубиками й картками: проти друга, випадкового суперника або бота. Партія триває 10 раундів.',
    reply_markup: {
      inline_keyboard: code
        ? [[open('⚔️ Прийняти виклик', `/r/${code}`)]]
        : [
            [open('🎮 Грати', '/')],
            ...friends.slice(0, FRIENDS_SHOWN).map((f) => [open(`⚔️ Покликати: ${f.nick}`, `/play/${f.ref}`)]),
            [open('➕ Новий друг', '/new?mode=friend')],
          ],
    },
  }
}

/** The button of an invitation. */
async function pressed(query: NonNullable<Update['callback_query']>, env: Env): Promise<object | null> {
  const id = query.from?.id
  if (typeof query.id !== 'string' || typeof id !== 'number' || typeof query.data !== 'string') return null
  const reply = (text?: string) => ({ method: 'answerCallbackQuery', callback_query_id: query.id, ...(text ? { text } : {}) })
  const [, action, value] = /^(no|bl|ub):([A-Za-z0-9]{1,16})$/.exec(query.data) ?? []
  const message = query.message?.message_id
  if (!action) return reply()
  if (action === 'no') return reply((await hubOf(env).decline(id, value)) ? undefined : 'Запрошення вже неактуальне')
  if (typeof message === 'number') await hubOf(env).block(id, value, action === 'bl', message)
  return reply()
}

async function respond(update: Update, env: Env, origin: string): Promise<object | null> {
  if (update.callback_query) return pressed(update.callback_query, env)
  const member = update.my_chat_member
  if (member) {
    // The player has blocked the bot, or let it back.
    if (member.chat?.type === 'private' && typeof member.chat.id === 'number') await hubOf(env).setCanWrite(member.chat.id, member.new_chat_member?.status === 'member')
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
