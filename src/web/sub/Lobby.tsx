/** Waiting in a room: the two crews, the invitation, and «start» for the host. */
import { useEffect, useRef, useState } from 'react'
import type { SubClientMsg, SubSnapshot } from '../../shared/subProtocol'
import { inviteSub, useFriends } from '../friends'
import { inviteNews, type Called } from '../phone/news'
import { FriendRow } from '../screens/FriendRow'
import { copyText } from '../screens/Lobby'
import { inTelegram, loadBot, shareInTelegram, telegramInvite } from '../telegram'
import { BoatCrew } from './Crew'
import { T } from './text'

export function Lobby({ room, uneven, onSend, onLeave, onRules }: { room: SubSnapshot; uneven: boolean; onSend: (msg: Extract<SubClientMsg, { t: 'start' | 'board' | 'swap' }>) => void; onLeave: () => void; onRules: () => void }) {
  const invitation = () => telegramInvite(room.code, undefined, 's_')
  const [link, setLink] = useState(() => invitation() ?? `${location.origin}/sub/r/${room.code}`)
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
      const { nick, sent } = await inviteSub(ref, room.code)
      setCalled({ nick, sent })
    } catch {
      setFailed(true)
    }
    setCalling(false)
  }
  const news = inviteNews(failed, called, room.declined)
  const side = room.players[room.you].side
  const sizes = [0, 1].map((s) => room.players.filter((p) => p.side === s && p.online).length)
  const able = sizes[0] > 0 && sizes[1] > 0 && Math.abs(sizes[0] - sizes[1]) <= 1
  return (
    <main className="sub sub-lobby" data-testid="sub-lobby">
      <header>
        <button type="button" className="sub-back" aria-label={T.leave} onClick={onLeave}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <h1>{T.lobby}</h1>
        <button type="button" className="sub-back" aria-label={T.rules} onClick={onRules}>
          ?
        </button>
      </header>
      <div className="sub-scroll">
        {news.length > 0 && (
          <p className="sub-news" role="status" data-testid="sub-call-news">
            {news.join('. ')}
          </p>
        )}
        <FriendRow friends={friends} title={T.callFriend} busy={calling} onPick={(f) => void call(f.ref)} />
        <p>{T.inviteHint}</p>
        <div className="sub-link">
          <input ref={field} readOnly value={link} data-testid="sub-invite-link" aria-label={T.inviteLink} onFocus={(e) => e.target.select()} />
          <button type="button" onClick={copy}>
            {copied ? T.copied : T.copy}
          </button>
        </div>
        {([side, 1 - side] as (0 | 1)[]).map((s) => (
          <BoatCrew key={s} room={room} side={s} onSwap={(i) => onSend({ t: 'swap', with: i })} onBoard={() => onSend({ t: 'board', side: s })} />
        ))}
      </div>
      <footer>
        {!able && <p>{sizes[0] + sizes[1] < 2 ? T.needTwo : T.needEven}</p>}
        {uneven && able && <p>{T.needEven}</p>}
        <div className="sub-pair">
          <button type="button" className="sub-choice brass" onClick={share}>
            <b>{T.share}</b>
          </button>
          {room.you === room.host ? (
            <button type="button" className="sub-ready" data-testid="sub-begin" disabled={!able} onClick={() => onSend({ t: 'start' })}>
              {T.begin}
            </button>
          ) : (
            <p>{T.waitingHost(room.players[room.host]?.nick ?? '')}</p>
          )}
        </div>
      </footer>
    </main>
  )
}
