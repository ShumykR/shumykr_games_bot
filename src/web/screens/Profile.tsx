import { useState } from 'react'
import { Avatar } from '../avatars'
import { t } from '../i18n'
import { myProfile } from '../profile'
import { saveProfile } from '../storage'
import { goHome, Screen } from './Screen'

/** Returns to where the player came from, or home if they opened this address directly. */
const leave = () => ((history.state as { inApp?: boolean } | null)?.inApp ? history.back() : goHome())

export function Profile() {
  const [profile, setProfile] = useState(myProfile)
  const nick = profile.nick.trim()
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
        <Avatar index={profile.avatar} size={104} />
      </div>
      <label className="field">
        <span>{t('nick')}</span>
        <input value={profile.nick} maxLength={16} autoComplete="off" enterKeyHint="done" onChange={(e) => setProfile({ ...profile, nick: e.target.value })} />
      </label>
      <div className="avatar-grid" role="radiogroup" aria-label={t('avatar')}>
        {Array.from({ length: 12 }, (_, i) => (
          <button key={i} type="button" role="radio" aria-checked={profile.avatar === i} aria-label={`${t('avatar')} ${i + 1}`} onClick={() => setProfile({ ...profile, avatar: i })}>
            <Avatar index={i} size={56} />
          </button>
        ))}
      </div>
    </Screen>
  )
}
