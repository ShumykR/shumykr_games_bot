/** Calls to the Telegram Bot API. */
import type { Env } from './env'
import type { Call } from './HubCore'

const API = 'https://api.telegram.org'
const TIMEOUT_MS = 5000

export interface Reply {
  ok: boolean
  result?: unknown
  error_code?: number
  description?: string
}

/** Never throws: Telegram not answering must not break a match. */
export function callTelegram(env: Env, { method, body }: Call): Promise<Reply> {
  return post(env, method, { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
}

/** A picture cannot go as JSON. */
export function sendPhoto(env: Env, chat: number, photo: Blob): Promise<Reply> {
  const form = new FormData()
  form.set('chat_id', String(chat))
  form.set('photo', photo, 'zlamanyi-telefon.png')
  return post(env, 'sendPhoto', { body: form })
}

async function post(env: Env, method: string, init: RequestInit): Promise<Reply> {
  if (!env.TELEGRAM_BOT_TOKEN) return { ok: false }
  try {
    const response = await fetch(`${env.TELEGRAM_API ?? API}/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
      method: 'POST',
      ...init,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const reply = (await response.json()) as Reply
    if (!reply.ok) console.warn(`telegram ${method}: ${reply.error_code}`)
    return reply
  } catch {
    // The address contains the token, so the error itself is not logged.
    console.warn(`telegram ${method}: no answer`)
    return { ok: false }
  }
}
