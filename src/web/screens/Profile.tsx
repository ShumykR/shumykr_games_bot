import { useState } from 'react'
import { Avatar } from '../avatars'
import { t } from '../i18n'
import { myProfile } from '../profile'
import { saveProfile } from '../storage'
import { telegramPhoto } from '../telegram'
import { goHome, Screen } from './Screen'

/** Returns to where the player came from, or home if they opened this address directly. */
const leave = () => ((history.state as { inApp?: boolean } | null)?.inApp ? history.back() : goHome())

export function Profile() {
  const [profile, setProfile] = useState(myProfile)
  const nick = profile.nick.trim()
  const photo = telegramPhoto()
  return (
    <Screen
      title={t('profile')}
      onBack={leave}
      testid="profile"
      footer={
        <button
          type="button"
          className="primary"
          disabled={!nick}
          onClick={() => {
            saveProfile({ ...profile, nick })
            leave()
          }}
        >
          {t('save')}
        </button>
      }
    >
      <div className="big-avatar">
        <Avatar index={profile.avatar} photo={profile.photo} size={104} />
      </div>
      <label className="field">
        <span>{t('nick')}</span>
        <input value={profile.nick} maxLength={16} autoComplete="off" enterKeyHint="done" onChange={(e) => setProfile({ ...profile, nick: e.target.value })} />
      </label>
      <div className="avatar-grid" role="radiogroup" aria-label={t('avatar')}>
        {photo && (
          <button type="button" role="radio" aria-checked={!!profile.photo} aria-label={t('telegramPhoto')} data-testid="telegram-photo" onClick={() => setProfile({ nick: profile.nick, avatar: profile.avatar, photo })}>
            <Avatar index={profile.avatar} photo={photo} size={56} />
          </button>
        )}
        {Array.from({ length: 12 }, (_, i) => (
          <button key={i} type="button" role="radio" aria-checked={!profile.photo && profile.avatar === i} aria-label={`${t('avatar')} ${i + 1}`} onClick={() => setProfile({ nick: profile.nick, avatar: i, ...(photo ? { drawn: true } : {}) })}>
            <Avatar index={i} size={56} />
          </button>
        ))}
      </div>
    </Screen>
  )
}
