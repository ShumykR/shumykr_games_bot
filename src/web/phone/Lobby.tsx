/** Waiting in a room: who is here, the invitation, and «start» for the host. */
import { useEffect, useRef, useState } from 'react'
import type { PhoneSnapshot } from '../../shared/phoneProtocol'
import { Avatar } from '../avatars'
import { invitePhone, useFriends } from '../friends'
import { ShareIcon } from '../icons'
import { FriendRow } from '../screens/FriendRow'
import { copyText } from '../screens/Lobby'
import { Screen } from '../screens/Screen'
import { inTelegram, loadBot, shareInTelegram, telegramInvite } from '../telegram'
import { T } from './text'

/** Who has been called just now: the bot has written to them, or could not. */
export interface Called {
  nick: string
  sent: boolean
}

export function Lobby({ room, onStart, onLeave }: { room: PhoneSnapshot; onStart: () => void; onLeave: () => void }) {
  const invitation = () => telegramInvite(room.code, undefined, 'p_')
  const [link, setLink] = useState(() => invitation() ?? `${location.origin}/phone/r/${room.code}`)
  useEffect(() => {
    void loadBot().then(() => setLink((plain) => invitation() ?? plain))
  }, [room.code])
  const field = useRef<HTMLInputElement>(null)
  const [copied, setCopied] = useState(false)
  const copy = async () => setCopied(await copyText(link, field.current))
  const share = async () => {
    if (inTelegram()) return shareInTelegram(link, T.shareText)
    if (!navigator.share) return copy()
    try {
      await navigator.share({ title: T.title, text: T.shareText, url: link })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') await copy()
    }
  }
  const friends = useFriends()
  const [called, setCalled] = useState(() => (history.state as { invited?: Called } | null)?.invited ?? null)
  const [calling, setCalling] = useState(false)
  const [failed, setFailed] = useState(false)
  const call = async (ref: string) => {
    setCalling(true)
    setFailed(false)
    try {
      const { nick, sent } = await invitePhone(ref, room.code)
      setCalled({ nick, sent })
    } catch {
      setFailed(true)
    }
    setCalling(false)
  }
  // A refusal answers the call that was just made.
  const declined = room.declined?.length ? T.callDeclined(room.declined) : null
  const news = failed ? T.callFailed : (declined ?? (called && (called.sent ? T.callSent : T.callUnsent)(called.nick)))
  const isHost = room.you === room.host
  const ready = room.players.filter((p) => p.online).length >= 2
  return (
    <Screen
      title={T.lobby}
      testid="phone-lobby"
      onBack={onLeave}
      footer={
        <>
          <button type="button" className="secondary" onClick={share}>
            <ShareIcon />
            {T.share}
          </button>
          {isHost ? (
            <button type="button" className="primary" disabled={!ready} onClick={onStart}>
              {T.start}
            </button>
          ) : (
            <p className="waiting-note">{T.waitingHost(room.players[room.host]?.nick ?? '')}</p>
          )}
        </>
      }
    >
      {news && (
        <p className="call-news" role="status" data-testid="call-news">
          {news}
        </p>
      )}
      <FriendRow friends={friends} title={T.callFriend} busy={calling} onPick={(f) => void call(f.ref)} />
      <p className="lead">{ready ? T.inviteHint : `${T.inviteHint} ${T.needTwo}`}</p>
      <div className="link-row">
        <input ref={field} readOnly value={link} data-testid="invite-link" aria-label={T.inviteLink} onFocus={(e) => e.target.select()} />
        <button type="button" className="copy" onClick={copy}>
          {copied ? T.copied : T.copy}
        </button>
      </div>
      <div className="card phone-players" data-testid="phone-players">
        <small>{T.players(room.players.length)}</small>
        {room.players.map((p, i) => (
          <div key={i} className={p.online ? 'phone-player' : 'phone-player away'}>
            <Avatar index={p.avatar} size={36} />
            <strong>{p.nick}</strong>
            <span>{[i === room.you && T.you, i === room.host && T.host, !p.online && T.away].filter(Boolean).join(', ')}</span>
          </div>
        ))}
      </div>
    </Screen>
  )
}
