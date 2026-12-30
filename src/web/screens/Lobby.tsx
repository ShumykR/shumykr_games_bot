/** Waiting in a room: inviting a friend, or for a queue match the other player's connection. */
import { useEffect, useRef, useState } from 'react'
import { getMap } from '../../maps'
import type { RoomSnapshot } from '../../shared/protocol'
import { Avatar } from '../avatars'
import { inviteFriend, useFriends } from '../friends'
import { t, tx } from '../i18n'
import { ShareIcon } from '../icons'
import { navigate } from '../router'
import { clearResume } from '../storage'
import { inTelegram, loadBot, shareInTelegram, telegramInvite } from '../telegram'
import { FriendRow } from './FriendRow'
import { MapPreview } from './MapPreview'
import { Dots, goHome, Screen } from './Screen'

const NO_SHOW_MS = 15_000

/** The clipboard API needs https; the old command works on any address. */
export async function copyText(text: string, field: HTMLInputElement | null): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    field?.select()
    return document.execCommand('copy')
  }
}

function Versus({ room }: { room: RoomSnapshot }) {
  const me = room.players[room.seat]
  return (
    <div className="versus">
      <div>
        {me && <Avatar index={me.avatar} photo={me.photo} size={64} />}
        <span>{me?.nick}</span>
      </div>
      <Dots />
      <div>
        <span className="empty-seat">?</span>
        <span>…</span>
      </div>
    </div>
  )
}

/** Who has been called: the bot has written to them, or could not. */
interface Called {
  nick: string
  sent: boolean
}

function Invite({ room, giveUpSeat }: { room: RoomSnapshot; giveUpSeat: () => void }) {
  const [called, setCalled] = useState(() => (history.state as { invited?: Called } | null)?.invited ?? null)
  const [calling, setCalling] = useState(false)
  const [failed, setFailed] = useState(false)
  const friends = useFriends()
  const call = async (ref: string) => {
    setCalling(true)
    setFailed(false)
    try {
      const { nick, sent } = await inviteFriend(ref, room.code)
      setCalled({ nick, sent })
      // Survives a reload.
      history.replaceState({ invited: { nick, sent } }, '')
    } catch {
      setFailed(true)
    }
    setCalling(false)
  }
  const cancel = () => {
    giveUpSeat()
    goHome()
  }
  const news = failed
    ? t('callFailedTitle')
    : room.declined
      ? t('callDeclined', { nick: room.declined })
      : called && t(called.sent ? 'callSent' : 'callUnsent', { nick: called.nick })
  const [link, setLink] = useState(() => telegramInvite(room.code) ?? `${location.origin}/r/${room.code}`)
  useEffect(() => {
    void loadBot().then(() => setLink((plain) => telegramInvite(room.code) ?? plain))
  }, [room.code])
  const field = useRef<HTMLInputElement>(null)
  const [copied, setCopied] = useState(false)
  const copy = async () => setCopied(await copyText(link, field.current))
  const share = async () => {
    if (inTelegram()) return shareInTelegram(link, t('shareText'))
    if (!navigator.share) return copy()
    try {
      await navigator.share({ title: t('title'), text: t('shareText'), url: link })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') await copy()
    }
  }
  const map = getMap(room.mapId)
  return (
    <Screen
      title={t('inviteTitle')}
      testid="lobby"
      footer={
        <button type="button" className="primary share" onClick={share}>
          <ShareIcon />
          {t('share')}
        </button>
      }
    >
      <div className="card lobby-map">
        <MapPreview id={room.mapId} />
        <strong>{tx(map.name)}</strong>
      </div>
      {news && (
        <p className="call-news" role="status" data-testid="call-news">
          {news}
        </p>
      )}
      <FriendRow friends={friends} busy={calling} onPick={(f) => void call(f.ref)} />
      <p className="lead">{t('inviteHint')}</p>
      <div className="code" role="group" aria-label={`${t('roomCode')} ${room.code}`}>
        {[...room.code].map((c, i) => (
          <span key={i}>{c}</span>
        ))}
      </div>
      <div className="link-row">
        <input ref={field} readOnly value={link} data-testid="invite-link" aria-label={t('inviteLink')} onFocus={(e) => e.target.select()} />
        <button type="button" className="copy" onClick={copy}>
          {t(copied ? 'copied' : 'copy')}
        </button>
      </div>
      <Versus room={room} />
      <p className="waiting-note">{t('waitingFriend')}</p>
      {called && (
        <button type="button" className="secondary cancel" onClick={cancel}>
          {t('cancel')}
        </button>
      )}
    </Screen>
  )
}

/** `queued` is the map searched for, if the room came from the queue. */
function Matched({ room, queued, giveUpSeat }: { room: RoomSnapshot; queued: string; giveUpSeat: () => void }) {
  const [late, setLate] = useState(false)
  useEffect(() => {
    const id = setTimeout(() => setLate(true), NO_SHOW_MS)
    return () => clearTimeout(id)
  }, [])
  const again = () => {
    giveUpSeat()
    clearResume(room.code)
    navigate(`/queue?map=${queued}`, { replace: true })
  }
  const cancel = () => {
    giveUpSeat()
    goHome()
  }
  return (
    <Screen
      testid="lobby"
      footer={
        late && (
          <button type="button" className="primary" onClick={again}>
            {t('searchAgain')}
          </button>
        )
      }
    >
      <Versus room={room} />
      <p className="waiting-note">{t(late ? 'noShow' : 'waitingOpponent')}</p>
      <button type="button" className="secondary cancel" onClick={cancel}>
        {t('cancel')}
      </button>
    </Screen>
  )
}

export function Lobby({ room, giveUpSeat }: { room: RoomSnapshot; giveUpSeat: () => void }) {
  const queued = (history.state as { queue?: string } | null)?.queue
  return queued ? <Matched room={room} queued={queued} giveUpSeat={giveUpSeat} /> : <Invite room={room} giveUpSeat={giveUpSeat} />
}
