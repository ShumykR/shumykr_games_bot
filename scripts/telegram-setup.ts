// Points the bot at a deployed game: node scripts/telegram-setup.ts https://address
// The token comes from TELEGRAM_BOT_TOKEN. Safe to run again: every call only sets a value.
import { webhookSecret } from '../src/server/initData.ts'
import { GAMES } from '../src/shared/games.ts'

const token = process.env.TELEGRAM_BOT_TOKEN
const origin = process.argv[2] && new URL(process.argv[2]).origin
if (!token || !origin?.startsWith('https://')) throw new Error('usage: TELEGRAM_BOT_TOKEN=... node scripts/telegram-setup.ts https://address')

const api = process.env.TELEGRAM_API ?? 'https://api.telegram.org'

async function call(method: string, body: object = {}): Promise<any> {
  // Errors name the method only: the address contains the token.
  const response = await fetch(`${api}/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => {
    throw new Error(`${method}: no answer from Telegram`)
  })
  const { ok, result, description } = (await response.json()) as { ok: boolean; result?: unknown; description?: string }
  if (!ok) throw new Error(`${method}: ${description}`)
  return result
}

const me = await call('getMe')
await call('setWebhook', { url: `${origin}/api/telegram/webhook`, secret_token: await webhookSecret(token), allowed_updates: ['message', 'callback_query', 'my_chat_member'] })
await call('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Грати', web_app: { url: `${origin}/games` } } })
await call('setMyCommands', { commands: [{ command: 'start', description: 'Грати або покликати друга' }] })
await call('setMyShortDescription', { short_description: `Ігри з друзями: ${GAMES.map((g) => g.name).join(', ')}.` })
await call('setMyDescription', { description: `Ігри з друзями: покличте їх і грайте.\n\n${GAMES.map((g) => `${g.emoji} ${g.name} — ${g.about.uk}`).join('\n')}` })

console.log(`@${me.username} opens ${origin}`)
if (!me.has_main_web_app) {
  console.log(`Main Mini App is off, so invitations go through the chat with the bot. To open the game at once:
@BotFather > /mybots > @${me.username} > Bot Settings > Configure Mini App > Enable Mini App > ${origin}/`)
}
