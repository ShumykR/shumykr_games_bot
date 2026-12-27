/** Gets the picture of a chain to where the player can forward it from. */
import { initData, inTelegram, requestWrite } from '../telegram'

export type Delivery = 'sent' | 'shared' | 'saved' | 'cancelled' | 'blocked' | 'failed'

const NAME = 'zlamanyi-telefon.png'

/** Telegram's window can neither save nor share a file everywhere: the bot puts it into the player's chat. */
async function throughBot(picture: Blob, mayAsk = true): Promise<Delivery> {
  const form = new FormData()
  form.set('tg', initData() ?? '')
  form.set('photo', picture, NAME)
  const response = await fetch('/api/phone/album', { method: 'POST', body: form }).catch(() => null)
  if (response?.ok) return 'sent'
  if (response?.status !== 403) return 'failed'
  return mayAsk && (await requestWrite()) ? throughBot(picture, false) : 'blocked'
}

export async function deliver(picture: Blob): Promise<Delivery> {
  if (inTelegram()) return throughBot(picture)
  const file = new File([picture], NAME, { type: 'image/png' })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return 'shared'
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled'
    }
  }
  const url = URL.createObjectURL(picture)
  const link = document.createElement('a')
  link.href = url
  link.download = NAME
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return 'saved'
}
