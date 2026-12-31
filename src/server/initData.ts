/** Who opened the Mini App. Telegram signs the launch data with a key made from the bot's token. */
/** Older launch data is refused, so that a leaked copy does not work forever. */
export const MAX_AGE_S = 24 * 3600
const CLOCK_SKEW_S = 300
const PHOTO_MAX = 300

const encode = (text: string) => new TextEncoder().encode(text)

export async function hmac(key: string | ArrayBuffer, text: string): Promise<ArrayBuffer> {
  const raw = typeof key === 'string' ? encode(key) : key
  const imported = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return crypto.subtle.sign('HMAC', imported, encode(text))
}

export const hex = (data: ArrayBuffer) => [...new Uint8Array(data)].map((b) => b.toString(16).padStart(2, '0')).join('')

/** Compares without revealing by its timing how much of the guess was right. */
export function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/** Telegram repeats this in every update. Made from the token, so there is no second secret to keep. */
export const webhookSecret = async (token: string) => hex(await hmac(token, 'conquest-webhook'))

/** The player's Telegram id if `initData` is genuine and recent, else null. `now` is in ms. */
export const telegramId = async (initData: string, botToken: string, now: number) => (await telegramUser(initData, botToken, now))?.id ?? null

export interface TelegramUser {
  id: number
  canWrite: boolean // already lets the bot write to them
  name: { first_name?: unknown; username?: unknown } // as Telegram sends it
  photo?: string
}

/** Everything the games want to know of the player, or null as above. */
export async function telegramUser(initData: string, botToken: string, now: number): Promise<TelegramUser | null> {
  const fields = new URLSearchParams(initData)
  const hash = fields.get('hash')
  if (!hash) return null
  fields.delete('hash')
  const text = [...fields].map(([key, value]) => `${key}=${value}`).sort().join('\n')
  const expected = hex(await hmac(await hmac('WebAppData', botToken), text))
  if (!sameText(expected, hash)) return null

  const age = now / 1000 - Number(fields.get('auth_date') ?? NaN)
  if (!(age <= MAX_AGE_S && age >= -CLOCK_SKEW_S)) return null
  try {
    const user = JSON.parse(fields.get('user') ?? 'null') as { id?: unknown; allows_write_to_pm?: unknown; photo_url?: unknown; first_name?: unknown; username?: unknown } | null
    if (!Number.isSafeInteger(user?.id)) return null
    const { photo_url: photo, first_name, username } = user!
    const shown = typeof photo === 'string' && photo.startsWith('https://') && photo.length <= PHOTO_MAX
    return { id: user!.id as number, canWrite: user!.allows_write_to_pm === true, name: { first_name, username }, ...(shown ? { photo } : {}) }
  } catch {
    return null
  }
}
