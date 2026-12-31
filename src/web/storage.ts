/** What the device remembers. Every call works without storage too, for as long as the tab lives. */

const memory = new Map<string, string>()
const AVATARS = 12
const ROOMS_KEPT = 10
/** A match cannot outlast this, so an older one is no longer worth offering. */
const RESUME_MS = 45 * 60 * 1000
const ROOM_MS = 60 * 60 * 1000

export function read(key: string): string | null {
  try {
    return localStorage.getItem(`conquest.${key}`) ?? memory.get(key) ?? null
  } catch {
    return memory.get(key) ?? null
  }
}

export function write(key: string, value: string | null): void {
  if (value === null) memory.delete(key)
  else memory.set(key, value)
  try {
    if (value === null) localStorage.removeItem(`conquest.${key}`)
    else localStorage.setItem(`conquest.${key}`, value)
  } catch {
    // Private mode or a full quota: the copy in memory will do.
  }
}

/** crypto.randomUUID exists only on https and localhost; getRandomValues works everywhere. */
function uuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** The secret that keeps this device's seat. */
export function token(): string {
  let value = read('token')
  if (!value) write('token', (value = uuid()))
  return value
}

function json<T>(key: string): T | null {
  try {
    return JSON.parse(read(key) ?? 'null') as T | null
  } catch {
    return null
  }
}

/** Who the player is without Telegram: a drawing and a name for it, made once. `names` are in the order of the drawings. */
export function guest(names: string[]): { nick: string; avatar: number } {
  const saved = json<{ avatar: number; number: number }>('guest')
  const { avatar, number } = saved && Number.isInteger(saved.avatar) && Number.isInteger(saved.number) ? saved : { avatar: Math.floor(Math.random() * AVATARS), number: 10 + Math.floor(Math.random() * 90) }
  if (!saved) write('guest', JSON.stringify({ avatar, number }))
  return { nick: `${names[avatar % names.length]} ${number}`, avatar }
}

/** The room of a game for a company that the player was in last, or null once it must be gone: rooms do not live longer. */
export function lastRoom(game: string): string | null {
  const saved = json<{ code: string; at: number }>(`${game}.last`)
  return saved && Date.now() - saved.at < ROOM_MS ? saved.code : null
}
export const setLastRoom = (game: string, code: string | null) => write(`${game}.last`, code && JSON.stringify({ code, at: Date.now() }))

/** What older versions kept: nicks and drawings that players chose, and rooms without a time. */
export function dropOld(): void {
  for (const key of ['profile', 'phone.room', 'sub.room', 'bear.room']) write(key, null)
}

export const knowsRoom = (code: string) => (json<string[]>('rooms') ?? []).includes(code)

export function rememberRoom(code: string): void {
  const rest = (json<string[]>('rooms') ?? []).filter((c) => c !== code)
  write('rooms', JSON.stringify([code, ...rest].slice(0, ROOMS_KEPT)))
}

export function setResume(code: string): void {
  write('resume', JSON.stringify({ code, at: Date.now() }))
}

export function resumeCode(): string | null {
  const saved = json<{ code: string; at: number }>('resume')
  return saved && Date.now() - saved.at < RESUME_MS ? saved.code : null
}

export function clearResume(code: string): void {
  if (json<{ code: string }>('resume')?.code === code) write('resume', null)
}
