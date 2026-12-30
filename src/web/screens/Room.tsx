/** /r/CODE: the invitation, then whatever the server says the room is. */
import { useEffect, useState } from 'react'
import { getMap } from '../../maps'
import type { RoomInfo } from '../../shared/protocol'
import { Avatar } from '../avatars'
import { t, tx } from '../i18n'
import { MatchScreen } from '../match/MatchScreen'
import { myProfile } from '../profile'
import { navigate } from '../router'
import { OnlineSession, type OnlineState } from '../session/online'
import { browser, socketUrl } from '../session/platform'
import { clearResume, knowsRoom, rememberRoom, setResume, token } from '../storage'
import { allowWriting } from '../friends'
import { askToWrite, initData, inTelegram } from '../telegram'
import { useOnline } from '../useOnline'
import { Lobby } from './Lobby'
import { MapPreview } from './MapPreview'
import { Dots, goHome, Notice, Offline, Screen } from './Screen'

function Connecting() {
  return (
    <Screen testid="connecting">
      <p className="waiting-note">
        {t('connecting')} <Dots />
      </p>
    </Screen>
  )
}

/** Asks before taking a seat in somebody's room: one tap, with a chance to see who and where. */
function Invitation({ code, onJoin }: { code: string; onJoin: () => void }) {
  const [info, setInfo] = useState<RoomInfo | 'missing' | 'unknown' | null>(null)
  const [profile] = useState(myProfile)
  const online = useOnline()
  useEffect(() => {
    let gone = false
    fetch(`/api/rooms/${code}`)
      .then(async (r) => (r.ok ? ((await r.json()) as RoomInfo) : r.status === 404 ? 'missing' : 'unknown'))
      .catch(() => 'unknown' as const)
      .then((found) => {
        if (gone) return
        // A game that has started has no invitation to show: the server seats us or says it is full.
        if (typeof found === 'object' && found.status !== 'waiting') onJoin()
        else setInfo(found)
      })
    return () => {
      gone = true
    }
  }, [code])

  if (!online) return <Offline />
  if (info === null) return <Connecting />
  if (info === 'missing') return <Notice testid="not-found" title={t('notFoundTitle')} text={t('notFoundText')} />
  const known = info === 'unknown' ? null : info
  return (
    <Screen
      testid="invitation"
      footer={
        <button type="button" className="primary big" onClick={onJoin}>
          {t('join')}
        </button>
      }
    >
      {known?.host && (
        <div className="big-avatar">
          <Avatar index={known.host.avatar} photo={known.host.photo} size={88} />
        </div>
      )}
      <h2 className="invite-title">{known?.host ? t('invitesYou', { nick: known.host.nick }) : t('invitedToGame')}</h2>
      {known && (
        <div className="card lobby-map">
          <MapPreview id={known.mapId} />
          <strong>{tx(getMap(known.mapId).name)}</strong>
        </div>
      )}
      <div className="card you-row">
        <Avatar index={profile.avatar} photo={profile.photo} size={44} />
        <div>
          <small>{t('youPlayAs')}</small>
          <strong>{profile.nick}</strong>
        </div>
        <button type="button" className="copy" onClick={() => navigate('/profile', { state: { inApp: true } })}>
          {t('change')}
        </button>
      </div>
    </Screen>
  )
}

function Connected({ code }: { code: string }) {
  const [session, setSession] = useState<OnlineSession | null>(null)
  const [state, setState] = useState<OnlineState | null>(null)
  const online = useOnline()

  useEffect(() => {
    const next = new OnlineSession(socketUrl(`/api/rooms/${code}/ws`), { token: token(), profile: myProfile(), tg: initData() }, browser)
    next.watch(setState)
    next.start()
    setSession(next)
    // So that friends can call this player next time. Strangers from the queue cannot.
    if (!(history.state as { queue?: string } | null)?.queue) askToWrite(() => void allowWriting())
    return () => next.leave()
  }, [code])

  const status = state?.room?.status
  const fatal = state?.fatal
  useEffect(() => {
    if (status === 'playing') setResume(code)
    if (status === 'over' || fatal === 'full' || fatal === 'not_found') clearResume(code)
  }, [status, fatal, code])

  if (fatal === 'full') return <Notice testid="full" title={t('fullTitle')} text={t('fullText')} />
  if (fatal === 'not_found') return <Notice testid="not-found" title={t('notFoundTitle')} text={t('notFoundText')} />
  if (fatal === 'replaced') {
    return <Notice testid="replaced" title={t('replacedTitle')} text={t('replacedText')} action={{ label: t('playHere'), run: () => session!.start() }} />
  }
  if (!session || !state?.room) return online ? <Connecting /> : <Offline />
  if (state.room.status === 'waiting') {
    return (
      <>
        <Lobby room={state.room} giveUpSeat={() => session.giveUpSeat()} />
        {state.connection !== 'ok' && <div className="banner">{t('reconnecting')}</div>}
      </>
    )
  }
  return <MatchScreen key={code} session={session} mode="online" onExit={goHome} />
}

export function Room({ code }: { code: string }) {
  const [joined, setJoined] = useState(() => {
    // In Telegram the invitation was the message: its button is the one tap.
    if (inTelegram()) rememberRoom(code)
    return knowsRoom(code)
  })
  if (joined) return <Connected code={code} />
  return (
    <Invitation
      code={code}
      onJoin={() => {
        rememberRoom(code)
        setJoined(true)
      }}
    />
  )
}
