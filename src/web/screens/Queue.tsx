import { useEffect, useState } from 'react'
import type { MapId } from '../../engine/types'
import { getMap, MAP_IDS } from '../../maps'
import { Avatar } from '../avatars'
import { t, tx } from '../i18n'
import { myProfile } from '../profile'
import { navigate } from '../router'
import { browser, socketUrl } from '../session/platform'
import { QueueSearch } from '../session/queue'
import { rememberRoom, token } from '../storage'
import { useOnline } from '../useOnline'
import { MapPreview } from './MapPreview'
import { Dots, goHome, Notice, Offline, Screen } from './Screen'

const BOT_OFFER_S = 20
const BOT_AVATAR = 2

export function Queue({ map }: { map: MapId | 'any' }) {
  const [profile] = useState(myProfile)
  const [seconds, setSeconds] = useState(0)
  const [replaced, setReplaced] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const online = useOnline()

  useEffect(() => {
    const search = new QueueSearch(socketUrl(`/api/queue/ws?map=${map}`), token(), browser, {
      matched(code) {
        rememberRoom(code)
        navigate(`/r/${code}`, { replace: true, state: { queue: map } })
      },
      replaced: () => setReplaced(true),
    })
    search.start()
    const started = Date.now()
    const clock = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 500)
    return () => {
      clearInterval(clock)
      search.stop()
    }
  }, [map, attempt])

  if (!online) return <Offline />
  if (replaced) {
    const again = () => {
      setReplaced(false)
      setSeconds(0)
      setAttempt(attempt + 1)
    }
    return <Notice testid="replaced" title={t('replacedTitle')} text={t('searchReplacedText')} action={{ label: t('playHere'), run: again }} />
  }

  const bot = () => navigate(`/bot?map=${map === 'any' ? MAP_IDS[Math.floor(Math.random() * MAP_IDS.length)] : map}`, { replace: true })
  return (
    <Screen
      title={t('quickMatch')}
      testid="queue"
      footer={
        <button type="button" className="secondary" onClick={goHome}>
          {t('cancel')}
        </button>
      }
    >
      <div className="radar" aria-hidden="true">
        <i />
        <i />
        <Avatar index={profile.avatar} photo={profile.photo} size={76} />
      </div>
      <h2 className="searching">
        {t('searching')} <Dots />
      </h2>
      <p className="elapsed">
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
      </p>
      {seconds >= BOT_OFFER_S ? (
        <div className="card bot-offer" data-testid="bot-offer">
          <div className="bot-head">
            <Avatar index={BOT_AVATAR} size={48} />
            <strong>{t('botOfferTitle')}</strong>
          </div>
          <p>{t('botOfferText')}</p>
          <button type="button" className="primary" onClick={bot}>
            {t('botOfferAccept')}
          </button>
        </div>
      ) : (
        <div className="card lobby-map">
          {map !== 'any' && <MapPreview id={map} />}
          <strong>{map === 'any' ? t('anyMap') : tx(getMap(map).name)}</strong>
        </div>
      )}
    </Screen>
  )
}
