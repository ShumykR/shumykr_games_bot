/** A picture of a chain, made by the player's app, sent by the bot to that player, who forwards it from the chat. */
import type { Env } from './env'
import { sendPhoto } from './botApi'
import { telegramUser } from './initData'
import { LAUNCH_DATA_MAX } from '../shared/validate'

export const MAX_ALBUM_BYTES = 3 * 1024 * 1024

const status = (code: number) => new Response(null, { status: code })

export async function sendAlbum(request: Request, env: Env): Promise<Response> {
  // Before reading: the picture, the launch data and the wrapping of the form.
  if (Number(request.headers.get('content-length') ?? 0) > MAX_ALBUM_BYTES + 2 * LAUNCH_DATA_MAX) return status(413)
  const form = await request.formData().catch(() => null)
  const tg = form?.get('tg')
  const photo = form?.get('photo') as Blob | string | null | undefined
  if (typeof tg !== 'string' || !photo || typeof photo === 'string' || photo.type !== 'image/png') return status(400)
  if (photo.size > MAX_ALBUM_BYTES) return status(413)
  const user = env.TELEGRAM_BOT_TOKEN ? await telegramUser(tg, env.TELEGRAM_BOT_TOKEN, Date.now()) : null
  if (!user) return status(401)
  const reply = await sendPhoto(env, user.id, photo)
  if (reply.ok) return status(200)
  // The player has never started the bot, or has blocked it.
  return status(reply.error_code === 403 || reply.description?.includes('chat not found') ? 403 : 502)
}
