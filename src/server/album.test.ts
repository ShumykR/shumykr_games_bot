import { afterEach, describe, expect, it, vi } from 'vitest'
import { MAX_ALBUM_BYTES, sendAlbum } from './album'
import type { Env } from './env'
import { hex, hmac } from './initData'

const TOKEN = '123:test'
const env = { TELEGRAM_BOT_TOKEN: TOKEN } as Env

async function launch(id: number): Promise<string> {
  const fields = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id }) })
  const text = [...fields].map(([k, v]) => `${k}=${v}`).sort().join('\n')
  fields.set('hash', hex(await hmac(await hmac('WebAppData', TOKEN), text)))
  return fields.toString()
}
function upload(tg: string, photo: Blob | string = new Blob(['png'], { type: 'image/png' })) {
  const form = new FormData()
  form.set('tg', tg)
  form.set('photo', photo)
  return new Request('https://game/api/phone/album', { method: 'POST', body: form })
}
function telegram(reply: object) {
  const fetch = vi.fn(async (..._: unknown[]) => Response.json(reply))
  vi.stubGlobal('fetch', fetch)
  return fetch
}

afterEach(() => vi.unstubAllGlobals())

describe('sending the picture of a chain', () => {
  it('sends it to the one who asked, and to nobody else', async () => {
    const fetch = telegram({ ok: true })
    expect((await sendAlbum(upload(await launch(42)), env)).status).toBe(200)
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(`https://api.telegram.org/bot${TOKEN}/sendPhoto`)
    const body = init.body as FormData
    expect(body.get('chat_id')).toBe('42')
    expect((body.get('photo') as Blob).size).toBe(3)
  })

  it('refuses a stranger, a thing that is not a picture and a huge one', async () => {
    const fetch = telegram({ ok: true })
    expect((await sendAlbum(upload('user=1&hash=2'), env)).status).toBe(401)
    const tg = await launch(42)
    expect((await sendAlbum(upload(tg, 'text'), env)).status).toBe(400)
    expect((await sendAlbum(upload(tg, new Blob(['<p>'], { type: 'text/html' })), env)).status).toBe(400)
    expect((await sendAlbum(upload(tg, new Blob([new Uint8Array(MAX_ALBUM_BYTES + 1)], { type: 'image/png' })), env)).status).toBe(413)
    expect((await sendAlbum(new Request('https://game/api/phone/album', { method: 'POST', body: 'junk' }), env)).status).toBe(400)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('says when the bot may not write', async () => {
    for (const reply of [{ ok: false, error_code: 403 }, { ok: false, error_code: 400, description: 'Bad Request: chat not found' }]) {
      telegram(reply)
      expect((await sendAlbum(upload(await launch(42)), env)).status).toBe(403)
    }
    telegram({ ok: false, error_code: 500 })
    expect((await sendAlbum(upload(await launch(42)), env)).status).toBe(502)
  })
})
