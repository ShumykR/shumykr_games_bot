/** The Telegram bot: answers /start with a button that opens the game. */
import type { BotInfo } from '../shared/protocol'
import type { Env } from './env'
import { sameText, webhookSecret } from './initData'

const API = 'https://api.telegram.org'
const INFO_KEPT_MS = 10 * 60 * 1000
/** After a failure: visitors must not turn into a stream of requests to Telegram. */
const RETRY_MS = 30 * 1000
const MAX_UPDATE_BYTES = 256 * 1024

interface Update {
  message?: { chat?: { id?: unknown; type?: unknown }; text?: unknown }
}

/** The answer to an update: a Bot API call that Telegram makes from the webhook's response, or null. */
export function answer(update: Update, origin: string): object | null {
  const { chat, text } = update.message ?? {}
  // A button that opens the game directly is allowed only in a private chat.
  if (chat?.type !== 'private' || typeof chat.id !== 'number' || typeof text !== 'string') return null
  const code = /^\/start ([A-Za-z0-9]{1,16})$/.exec(text)?.[1].toUpperCase()
  return {
    method: 'sendMessage',
    chat_id: chat.id,
    text: code
      ? '⚔️ Вас кличуть на партію в Conquest! Натисніть кнопку, щоб приєднатися.'
      : '🗺️ Conquest — покрокова стратегія на двох.\n\nЗахоплюйте мапу кубиками й картками: проти друга, випадкового суперника або бота. Партія триває 10 раундів.',
    reply_markup: { inline_keyboard: [[{ text: code ? '⚔️ Прийняти виклик' : '🎮 Грати', web_app: { url: code ? `${origin}/r/${code}` : `${origin}/` } }]] },
  }
}

export async function webhook(request: Request, env: Env, origin: string): Promise<Response> {
  const token = env.TELEGRAM_BOT_TOKEN
  if (!token) return new Response('no bot', { status: 404 })
  const given = request.headers.get('x-telegram-bot-api-secret-token') ?? ''
  if (!sameText(given, await webhookSecret(token))) return new Response('forbidden', { status: 403 })
  if (Number(request.headers.get('content-length') ?? 0) > MAX_UPDATE_BYTES) return new Response('ok')
  // Anything but a 2xx makes Telegram send the same update again.
  try {
    const reply = answer((await request.json()) as Update, origin)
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
  let info: BotInfo | null = null
  try {
    const response = await fetch(`${env.TELEGRAM_API ?? API}/bot${env.TELEGRAM_BOT_TOKEN}/getMe`, { signal: AbortSignal.timeout(5000) })
    const { result } = (await response.json()) as { result?: { username?: string; has_main_web_app?: boolean } }
    if (result?.username) info = { username: result.username, mainApp: result.has_main_web_app === true }
  } catch {
    // Invitations fall back to the plain link.
  }
  known = { info, until: Date.now() + (info ? INFO_KEPT_MS : RETRY_MS) }
  return info
}
