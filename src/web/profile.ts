import type { Profile } from '../shared/protocol'
import { avatarNames } from './i18n'
import { guest } from './storage'
import { telegramNick, telegramPhoto } from './telegram'

/** The player as they see themselves: in Telegram with its name and photo, elsewhere as a guest. The server learns both from Telegram itself. */
export function myProfile(): Profile {
  const profile = guest(avatarNames())
  const [nick, photo] = [telegramNick(), telegramPhoto()]
  return { nick: nick ?? profile.nick, avatar: profile.avatar, ...(photo ? { photo } : {}) }
}
