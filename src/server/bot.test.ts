// @ts-expect-error The server is typed for Workers; this test runs in Node.
import { createHmac } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { answer, webhook } from './bot'
import type { Env } from './env'
import { MAX_AGE_S, telegramId, telegramUser, webhookSecret } from './initData'
import { shownProfile } from './shown'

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
    expect(await telegramUser(sign(fields()), TOKEN, NOW)).toEqual({ id: 5_000_000_001, canWrite: false, name: { first_name: 'Оля & Ко' } })
    const user = JSON.stringify({ id: 9, allows_write_to_pm: true })
    expect(await telegramUser(sign(fields({ user })), TOKEN, NOW)).toEqual({ id: 9, canWrite: true, name: {} })
    const photo = async (url: unknown) => (await telegramUser(sign(fields({ user: JSON.stringify({ id: 9, photo_url: url }) })), TOKEN, NOW))!.photo
    expect(await photo('https://t.me/i/userpic/320/a.svg')).toBe('https://t.me/i/userpic/320/a.svg')
    for (const bad of ['javascript:alert(1)', 'http://t.me/a', `https://t.me/${'a'.repeat(300)}`, 5]) expect(await photo(bad)).toBeUndefined()
  })

  it('shows a player as Telegram knows them, whatever the app says', () => {
    const said = { nick: 'Адмін', avatar: 1 }
    const user = { id: 9, canWrite: false, name: { first_name: 'Оля' } }
    expect(shownProfile(said, { ...user, photo: 'https://t.me/a' })).toEqual({ nick: 'Оля', avatar: 1, photo: 'https://t.me/a' })
    expect(shownProfile(said, user)).toEqual({ nick: 'Оля', avatar: 1 })
    expect(shownProfile(said, { ...user, name: {} })).toEqual(said)
    expect(shownProfile(said, null)).toEqual(said)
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
  afterEach(() => vi.unstubAllGlobals())
  const say = (text: string, type = 'private') => ({ message: { chat: { id: 7, type }, text } })
  const button = (reply: any) => reply.reply_markup.inline_keyboard[0][0].web_app.url

  it('answers with a button that opens the game, or the room from an invitation', () => {
    expect(answer(say('/start'), 'https://game')).toMatchObject({ method: 'sendMessage', chat_id: 7 })
    expect(button(answer(say('/start'), 'https://game'))).toBe('https://game/conquest')
    expect(button(answer(say('hello'), 'https://game'))).toBe('https://game/conquest')
    expect(button(answer(say('/start abc234'), 'https://game'))).toBe('https://game/r/ABC234')
    expect(button(answer(say('/start ../evil'), 'https://game'))).toBe('https://game/conquest')
    expect(button(answer(say('/start p_ab12cd'), 'https://game'))).toBe('https://game/phone/r/AB12CD')
    expect(button(answer(say('/start s_ab12cd'), 'https://game'))).toBe('https://game/sub/r/AB12CD')
    expect(button(answer(say('/start b_ab12cd'), 'https://game'))).toBe('https://game/bear/r/AB12CD')
    expect(button(answer(say('/start c_ab12cd'), 'https://game'))).toBe('https://game/crowd/r/AB12CD')
    expect(button(answer(say('/start k_ab12cd'), 'https://game'))).toBe('https://game/rail/r/AB12CD')
    expect(button(answer(say('/start z_ab12cd'), 'https://game'))).toBe('https://game/kitchen/r/AB12CD')
  })

  const friends = Array.from({ length: 8 }, (_, i) => ({ ref: `ref${i}`, nick: `Друг ${i}`, avatar: 0, reachable: true }))

  it('offers every game, up to six friends and a new one, by references only', () => {
    const rows = (answer(say('/start'), 'https://game', friends) as any).reply_markup.inline_keyboard
    expect(rows[0].map((b: any) => b.web_app.url)).toEqual(['https://game/conquest', 'https://shumykr.github.io/head-bash/'])
    expect(rows[1].map((b: any) => b.web_app.url)).toEqual(['https://game/phone', 'https://game/sub'])
    expect(rows[2].map((b: any) => b.web_app.url)).toEqual(['https://game/bear', 'https://game/crowd'])
    expect(rows[3].map((b: any) => b.web_app.url)).toEqual(['https://game/rail', 'https://game/kitchen'])
    expect(rows.slice(4).map((r: any) => r.map((b: any) => b.callback_data))).toEqual([['f:ref0', 'f:ref1'], ['f:ref2', 'f:ref3'], ['f:ref4', 'f:ref5'], ['fnew']])
    expect(rows[4][0].text).toContain('Друг 0')
  })

  it('asks what to play with the friend, in the same message', async () => {
    const calls: any[] = []
    vi.stubGlobal('fetch', async (url: string, init: any) => (calls.push([url.split('/').at(-1), JSON.parse(init.body)]), Response.json({ ok: true, result: true })))
    const env = { TELEGRAM_BOT_TOKEN: TOKEN, HUB: { idFromName: () => 0, get: () => ({ friends: async () => friends }) } } as unknown as Env
    const secret = await webhookSecret(TOKEN)
    const press = async (data: string) => {
      const body = JSON.stringify({ callback_query: { id: 'q', from: { id: 7 }, data, message: { message_id: 5 } } })
      return (await webhook(new Request('https://game', { method: 'POST', body, headers: { 'x-telegram-bot-api-secret-token': secret } }), env, 'https://game')).json() as any
    }
    const targets = () => calls.at(-1)[1].reply_markup.inline_keyboard.flat().map((b: any) => b.web_app?.url ?? b.callback_data)

    expect(await press('f:ref7')).toEqual({ method: 'answerCallbackQuery', callback_query_id: 'q' })
    expect(calls.at(-1)).toMatchObject(['editMessageText', { chat_id: 7, message_id: 5 }])
    expect(calls.at(-1)[1].text).toContain('Друг 7')
    expect(targets()).toEqual(['https://game/play/ref7', 'hb:ref7', 'https://game/phone/play/ref7', 'https://game/sub/play/ref7', 'https://game/bear/play/ref7', 'https://game/crowd/play/ref7', 'https://game/rail/play/ref7', 'https://game/kitchen/play/ref7', 'menu'])
    await press('fnew')
    expect(targets()).toEqual(['https://game/new?mode=friend', 'hbnew', 'https://game/phone', 'https://game/sub', 'https://game/bear', 'https://game/crowd', 'https://game/rail', 'https://game/kitchen', 'menu'])
    await press('menu')
    expect(targets()).toContain('f:ref0')
    expect(calls).toHaveLength(3)
    expect((await press('f:stranger')).text).toBeTruthy()
    expect(calls).toHaveLength(3)
  })

  it('passes a refusal of a game for a company on to the hub', async () => {
    const heard: unknown[] = []
    const env = { TELEGRAM_BOT_TOKEN: TOKEN, HUB: { idFromName: () => 0, get: () => ({ partyDecline: async (...a: unknown[]) => (heard.push(a), a[1] === 7) }) } } as unknown as Env
    const secret = await webhookSecret(TOKEN)
    const press = async (id: number, button = 'pn') => {
      const body = JSON.stringify({ callback_query: { id: 'q', from: { id }, data: `${button}:ABC234`, message: { message_id: 5 } } })
      return (await webhook(new Request('https://game', { method: 'POST', body, headers: { 'x-telegram-bot-api-secret-token': secret } }), env, 'https://game')).json() as any
    }
    expect((await press(7)).text).toBeUndefined()
    expect((await press(8)).text).toBeTruthy()
    expect((await press(7, 'sn')).text).toBeUndefined()
    expect((await press(7, 'bn')).text).toBeUndefined()
    expect((await press(7, 'cn')).text).toBeUndefined()
    expect((await press(7, 'kn')).text).toBeUndefined()
    expect((await press(7, 'zn')).text).toBeUndefined()
    expect(heard).toEqual([['phone', 7, 'ABC234'], ['phone', 8, 'ABC234'], ['sub', 7, 'ABC234'], ['bear', 7, 'ABC234'], ['crowd', 7, 'ABC234'], ['rail', 7, 'ABC234'], ['kitchen', 7, 'ABC234']])
  })

  it('passes the buttons of invitations and a blocked bot on to the hub', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ ok: true, result: { username: 'games_bot' } }))
    const heard: unknown[] = []
    let arena = 'ok'
    const hub = {
      decline: async (...a: unknown[]) => (heard.push(['decline', ...a]), a[0] === 7),
      block: async (...a: unknown[]) => void heard.push(['block', ...a]),
      arenaInvite: async (...a: unknown[]) => (heard.push(['arenaInvite', ...a]), arena),
      arenaDecline: async (...a: unknown[]) => (heard.push(['arenaDecline', ...a]), true),
      arenaCancel: async (...a: unknown[]) => (heard.push(['arenaCancel', ...a]), false),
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

    heard.length = 0
    expect(JSON.parse(await press('hb:ref1'))).toEqual({ method: 'answerCallbackQuery', callback_query_id: 'q' })
    arena = 'unavailable'
    expect(JSON.parse(await press('hbnew')).text).toBe('Head Bash зараз недоступний')
    expect(JSON.parse(await press('hn:K7Q2M')).text).toBeUndefined()
    expect(JSON.parse(await press('hx:K7Q2M')).text).toBeTruthy()
    // Permission given in a Mini App: noted, not answered.
    expect(await post({ message: { chat: { id: 7, type: 'private' }, write_access_allowed: { from_request: true } } })).toBe('ok')
    expect(heard).toEqual([['arenaInvite', 7, 'ref1', 'games_bot'], ['arenaInvite', 7, null, 'games_bot'], ['arenaDecline', 7, 'K7Q2M'], ['arenaCancel', 7, 'K7Q2M'], ['setCanWrite', 7, true]])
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
