import { nickFrom } from '../shared/nick'
import type { Profile } from '../shared/protocol'
import type { TelegramUser } from './initData'

/** How the others see a player. In Telegram the name and the photo are those it has signed, whatever the app says. */
export function shownProfile(said: Profile, user: TelegramUser | null): Profile {
  if (!user) return said
  return { nick: nickFrom(user.name) ?? said.nick, avatar: said.avatar, ...(user.photo ? { photo: user.photo } : {}) }
}
