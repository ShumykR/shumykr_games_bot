import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

const memory = () => {
  const data = new Map<string, string>()
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) }
}
const load = () => import('./storage')

beforeEach(() => vi.resetModules())
afterEach(() => vi.unstubAllGlobals())

describe('storage', () => {
  it('keeps one token on the device', async () => {
    vi.stubGlobal('localStorage', memory())
    const first = (await load()).token()
    expect(first).toMatch(UUID)
    vi.resetModules()
    expect((await load()).token()).toBe(first)
  })

  it('makes a token without randomUUID, as on a plain http address', async () => {
    vi.stubGlobal('localStorage', memory())
    vi.stubGlobal('crypto', { getRandomValues: (a: Uint8Array) => a.map((_, i) => (a[i] = i * 17)) })
    expect((await load()).token()).toMatch(UUID)
  })

  it('works when storage throws', async () => {
    const refuse = () => {
      throw new Error('SecurityError')
    }
    vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse, removeItem: refuse })
    const storage = await load()
    expect(storage.token()).toBe(storage.token())
    storage.saveProfile({ nick: 'Кіт', avatar: 1 })
    expect(storage.loadProfile(['x'])).toEqual({ nick: 'Кіт', avatar: 1 })
  })

  it('generates a valid nick on the first visit and keeps it', async () => {
    vi.stubGlobal('localStorage', memory())
    const { loadProfile } = await load()
    const names = ['Кіт', 'Жаба', 'Робот', 'Лис', 'Сова', 'Панда', 'Лицар', 'Прибулець', 'Пінгвін', 'Ведмідь', 'Восьминіг', 'Привид']
    const profile = loadProfile(names)
    expect(profile.nick.startsWith(names[profile.avatar])).toBe(true)
    expect(profile.nick.length).toBeLessThanOrEqual(16)
    expect(loadProfile(names)).toEqual(profile)
  })

  it('puts the name from Telegram over a generated nick, but not over a chosen one', async () => {
    vi.stubGlobal('localStorage', memory())
    const s = await load()
    s.saveProfile({ nick: 'Лис 42', avatar: 3 })
    expect(s.loadProfile(['x'], 'Оля')).toEqual({ nick: 'Оля', avatar: 3 })
    s.saveProfile({ nick: 'Лисиця', avatar: 3, drawn: true, photo: 'https://t.me/x.jpg' })
    expect(s.loadProfile(['x'], 'Оля')).toEqual({ nick: 'Лисиця', avatar: 3, drawn: true })
  })

  it('remembers joined rooms and the one to resume', async () => {
    vi.stubGlobal('localStorage', memory())
    const s = await load()
    expect(s.knowsRoom('ABC234')).toBe(false)
    s.rememberRoom('ABC234')
    expect(s.knowsRoom('ABC234')).toBe(true)
    s.setResume('ABC234')
    expect(s.resumeCode()).toBe('ABC234')
    s.clearResume('ZZZ999')
    expect(s.resumeCode()).toBe('ABC234')
    s.clearResume('ABC234')
    expect(s.resumeCode()).toBeNull()
  })
})
