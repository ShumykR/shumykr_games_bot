import { avatarNames } from './i18n'
import { loadProfile } from './storage'

export const myProfile = () => loadProfile(avatarNames())
