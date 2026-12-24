/** Calls to the Telegram Bot API. */
import type { Env } from './env'
import type { Call } from './HubCore'

const API = 'https://api.telegram.org'
const TIMEOUT_MS = 5000

export interface Reply {
  ok: boolean
  result?: unknown
  error_code?: number
}

/** Never throws: Telegram not answering must not break a match. */
export async function callTelegram(env: Env, { method, body }: Call): Promise<Reply> {
  if (!env.TELEGRAM_BOT_TOKEN) return { ok: false }
  try {
    const response = await fetch(`${env.TELEGRAM_API ?? API}/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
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
