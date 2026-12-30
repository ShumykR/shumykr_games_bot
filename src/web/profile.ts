import type { OwnProfile } from '../shared/protocol'
import { avatarNames } from './i18n'
import { loadProfile } from './storage'
import { telegramNick, telegramPhoto } from './telegram'

/** The player as they see themselves: in Telegram with its photo, unless they have chosen a drawing. The server learns the photo from Telegram. */
export function myProfile(): OwnProfile {
  const profile = loadProfile(avatarNames(), telegramNick())
  const photo = telegramPhoto()
  return photo && !profile.drawn ? { ...profile, photo } : profile
}
