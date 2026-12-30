import { useEffect, useState } from 'react'
import type { RoomInfo } from '../../shared/protocol'
import { Avatar } from '../avatars'
import { switchLang, t } from '../i18n'
import { useFriends } from '../friends'
import { GamesIcon, HelpIcon } from '../icons'
import { myProfile } from '../profile'
import { navigate } from '../router'
import { clearResume, resumeCode } from '../storage'
import { useOnline } from '../useOnline'
import { FriendRow } from './FriendRow'
import { HeroMap } from './HeroMap'

/** The last online room, if the server says it is still being played. */
function useResume() {
  const [code, setCode] = useState<string | null>(null)
  useEffect(() => {
    const last = resumeCode()
    if (!last) return
    let gone = false
    fetch(`/api/rooms/${last}`)
      .then(async (r) => {
        if (r.status !== 404 && !r.ok) return
        const info = r.ok ? ((await r.json()) as RoomInfo) : null
        if (info?.status !== 'playing') clearResume(last)
        else if (!gone) setCode(last)
      })
      .catch(() => {}) // Offline: ask again next time.
    return () => {
      gone = true
    }
  }, [])
  return code
}

export function Home() {
  const [profile] = useState(myProfile)
  const resume = useResume()
  const online = useOnline()
  const friends = useFriends()
  return (
    <main className="home" data-testid="home">
      <div className="hero">
        <HeroMap />
        <div className="home-top">
          <button type="button" className="profile-chip" aria-label={t('profile')} onClick={() => navigate('/profile', { state: { inApp: true } })}>
            <Avatar index={profile.avatar} photo={profile.photo} size={34} />
            <span>{profile.nick}</span>
          </button>
          <span className="home-tools">
            <button type="button" className="round-button games-button" aria-label={t('games')} onClick={() => navigate('/games')}>
              <GamesIcon />
            </button>
            <button type="button" className="round-button help-button" aria-label={t('howToPlay')} onClick={() => navigate('/rules')}>
              <HelpIcon />
            </button>
            <button type="button" className="round-button lang-button" aria-label={t('switchLang')} onClick={switchLang}>
              {t('otherLang')}
            </button>
          </span>
        </div>
        <h1 className="logo">{t('title')}</h1>
      </div>
      <div className="home-actions">
        {resume && (
          <button type="button" className="resume" onClick={() => navigate(`/r/${resume}`)}>
            {t('resume')}
          </button>
        )}
        {!online && (
          <p id="offline-note" className="offline-note" role="status" data-testid="offline-note">
            {t('offlineNote')}
          </p>
        )}
        <button type="button" className="primary big" disabled={!online} aria-describedby={online ? undefined : 'offline-note'} onClick={() => navigate('/new?mode=friend')}>
          {t('playFriend')}
        </button>
        {online && <FriendRow friends={friends} onPick={(f) => navigate(`/play/${f.ref}`)} />}
        <div className="home-pair">
          <button type="button" className="secondary accent" disabled={!online} aria-describedby={online ? undefined : 'offline-note'} onClick={() => navigate('/new?mode=quick')}>
            {t('quickMatch')}
          </button>
          <button type="button" className="secondary" onClick={() => navigate('/new?mode=bot')}>
            {t('playBot')}
          </button>
        </div>
      </div>
    </main>
  )
}
