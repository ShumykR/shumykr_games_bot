/** /play/REF: calls a friend and goes straight to the room. The bot and the home screen lead here. */
import { useEffect, useState } from 'react'
import { inviteFriend } from '../friends'
import { t } from '../i18n'
import { navigate } from '../router'
import { rememberRoom } from '../storage'
import { useOnline } from '../useOnline'
import { Dots, Notice, Offline, Screen } from './Screen'

export function Play({ friend }: { friend: string }) {
  const [failed, setFailed] = useState(false)
  const online = useOnline()
  useEffect(() => {
    if (!online) return
    let gone = false
    inviteFriend(friend)
      .then(({ code, nick, sent }) => {
        if (gone) return
        rememberRoom(code)
        navigate(`/r/${code}`, { replace: true, state: { invited: { nick, sent } } })
      })
      .catch(() => {
        if (!gone) setFailed(true)
      })
    return () => {
      gone = true
    }
  }, [friend, online])
  if (!online) return <Offline />
  if (failed) {
    return <Notice testid="call-failed" title={t('callFailedTitle')} text={t('callFailedText')} action={{ label: t('playFriend'), run: () => navigate('/new?mode=friend', { replace: true }) }} />
  }
  return (
    <Screen testid="calling">
      <p className="waiting-note">
        {t('calling')} <Dots />
      </p>
    </Screen>
  )
}
