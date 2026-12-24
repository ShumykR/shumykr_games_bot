// @ts-expect-error The server is typed for Workers; this test runs in Node.
import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { answer, webhook } from './bot'
import type { Env } from './env'
import { MAX_AGE_S, telegramId, telegramUser, webhookSecret } from './initData'

const TOKEN = '123456:test-token'
const NOW = 1_800_000_000_000
const seconds = NOW / 1000

/** Signed as Telegram does it, by an independent implementation. */
function sign(fields: Record<string, string>, token = TOKEN) {
  const text = Object.keys(fields).sort().map((k) => `${k}=${fields[k]}`).join('\n')
  const key = createHmac('sha256', 'WebAppData').update(token).digest()
  return new URLSearchParams({ ...fields, hash: createHmac('sha256', key).update(text).digest('hex') }).toString()
}
const fields = (over = {}) => ({ auth_date: String(seconds - 60), query_id: 'q', signature: 'sig', user: JSON.stringify({ id: 5_000_000_001, first_name: 'Оля & Ко' }), ...over })

describe('launch data', () => {
  it('gives the id of the player Telegram vouches for', async () => {
    expect(await telegramId(sign(fields()), TOKEN, NOW)).toBe(5_000_000_001)
  })

  it('refuses data that was changed, signed for another bot, unsigned or broken', async () => {
    const genuine = sign(fields())
    expect(await telegramId(genuine.replace('5000000001', '5000000002'), TOKEN, NOW)).toBeNull()
    expect(await telegramId(sign(fields(), '9:other'), TOKEN, NOW)).toBeNull()
    expect(await telegramId(new URLSearchParams(fields()).toString(), TOKEN, NOW)).toBeNull()
    expect(await telegramId('', TOKEN, NOW)).toBeNull()
    expect(await telegramId(sign(fields({ user: '{' })), TOKEN, NOW)).toBeNull()
    expect(await telegramId(sign(fields({ user: '{"id":"1"}' })), TOKEN, NOW)).toBeNull()
  })

  it('tells whether the player lets the bot write', async () => {
    expect(await telegramUser(sign(fields()), TOKEN, NOW)).toEqual({ id: 5_000_000_001, canWrite: false })
    const user = JSON.stringify({ id: 9, allows_write_to_pm: true })
    expect(await telegramUser(sign(fields({ user })), TOKEN, NOW)).toEqual({ id: 9, canWrite: true })
  })

  it('refuses data that is old, from the future or undated', async () => {
    const at = (date: number) => telegramId(sign(fields({ auth_date: String(date) })), TOKEN, NOW)
    expect(await at(seconds - MAX_AGE_S)).not.toBeNull()
    expect(await at(seconds - MAX_AGE_S - 1)).toBeNull()
    expect(await at(seconds + 3600)).toBeNull()
    const { auth_date: _, ...undated } = fields()
    expect(await telegramId(sign(undated), TOKEN, NOW)).toBeNull()
  })
})

describe('the bot', () => {
  const say = (text: string, type = 'private') => ({ message: { chat: { id: 7, type }, text } })
  const button = (reply: any) => reply.reply_markup.inline_keyboard[0][0].web_app.url

  it('answers with a button that opens the game, or the room from an invitation', () => {
    expect(answer(say('/start'), 'https://game')).toMatchObject({ method: 'sendMessage', chat_id: 7 })
    expect(button(answer(say('/start'), 'https://game'))).toBe('https://game/')
    expect(button(answer(say('hello'), 'https://game'))).toBe('https://game/')
    expect(button(answer(say('/start abc234'), 'https://game'))).toBe('https://game/r/ABC234')
    expect(button(answer(say('/start ../evil'), 'https://game'))).toBe('https://game/')
  })

  it('offers up to five friends and a new one, by references only', () => {
    const friends = Array.from({ length: 7 }, (_, i) => ({ ref: `ref${i}`, nick: `Друг ${i}`, avatar: 0, reachable: true }))
    const rows = (answer(say('/start'), 'https://game', friends) as any).reply_markup.inline_keyboard
    expect(rows.map(([b]: any) => b.web_app.url)).toEqual(['https://game/', ...[0, 1, 2, 3, 4].map((i) => `https://game/play/ref${i}`), 'https://game/new?mode=friend'])
    expect(rows[1][0].text).toContain('Друг 0')
  })

  it('passes the buttons of invitations and a blocked bot on to the hub', async () => {
    const heard: unknown[] = []
    const hub = {
      decline: async (...a: unknown[]) => (heard.push(['decline', ...a]), a[0] === 7),
      block: async (...a: unknown[]) => void heard.push(['block', ...a]),
      setCanWrite: async (...a: unknown[]) => void heard.push(['setCanWrite', ...a]),
    }
    const env = { TELEGRAM_BOT_TOKEN: TOKEN, HUB: { idFromName: () => 0, get: () => hub } } as unknown as Env
    const secret = await webhookSecret(TOKEN)
    const post = async (update: object) => {
      const response = await webhook(new Request('https://game', { method: 'POST', body: JSON.stringify(update), headers: { 'x-telegram-bot-api-secret-token': secret } }), env, 'https://game')
      return response.text()
    }
    const press = (data: string, id = 7) => post({ callback_query: { id: 'q', from: { id }, data, message: { message_id: 5 } } })
    expect(JSON.parse(await press('no:ABC234'))).toEqual({ method: 'answerCallbackQuery', callback_query_id: 'q' })
    expect(JSON.parse(await press('no:ABC234', 8)).text).toBeTruthy()
    await press('bl:ref1')
    await press('ub:ref1')
    await press('drop table')
    await post({ my_chat_member: { chat: { id: 7, type: 'private' }, new_chat_member: { status: 'kicked' } } })
    expect(heard).toEqual([['decline', 7, 'ABC234'], ['decline', 8, 'ABC234'], ['block', 7, 'ref1', true, 5], ['block', 7, 'ref1', false, 5], ['setCanWrite', 7, false]])
  })

  it('says nothing in groups or to other updates', () => {
    expect(answer(say('/start', 'group'), 'https://game')).toBeNull()
    expect(answer({}, 'https://game')).toBeNull()
  })

  it('listens only to Telegram', async () => {
    const env = { TELEGRAM_BOT_TOKEN: TOKEN } as Env
    const post = (secret: string, body = JSON.stringify(say('/start'))) =>
      webhook(new Request('https://game/api/telegram/webhook', { method: 'POST', body, headers: { 'x-telegram-bot-api-secret-token': secret } }), env, 'https://game')
    expect((await post('')).status).toBe(403)
    expect((await post('0'.repeat(64))).status).toBe(403)
    const secret = await webhookSecret(TOKEN)
    expect(secret).toMatch(/^[A-Za-z0-9_-]{1,256}$/)
    expect(await (await post(secret)).json()).toMatchObject({ method: 'sendMessage' })
    expect((await post(secret, 'not json')).status).toBe(200)
    expect((await webhook(new Request('https://game', { method: 'POST' }), {} as Env, 'https://game')).status).toBe(404)
  })
})
