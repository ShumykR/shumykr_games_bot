import { avatarNames } from './i18n'
import { loadProfile } from './storage'
import { telegramNick } from './telegram'

export const myProfile = () => loadProfile(avatarNames(), telegramNick())
