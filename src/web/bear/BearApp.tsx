/** The bear on a bicycle. Loaded only when the player opens it. */
import '@fontsource/dela-gothic-one/cyrillic-400.css'
import '@fontsource/dela-gothic-one/latin-400.css'
import '@fontsource/fira-sans-condensed/cyrillic-500.css'
import '@fontsource/fira-sans-condensed/cyrillic-700.css'
import '@fontsource/fira-sans-condensed/latin-500.css'
import '@fontsource/fira-sans-condensed/latin-700.css'
import { useEffect, useRef, useState } from 'react'
import type { Split } from '../../bear/parts'
import { isHome } from '../../bear/points'
import type { BearSnapshot } from '../../shared/bearProtocol'
import { Avatar } from '../avatars'
import { myProfile } from '../profile'
import { navigate } from '../router'
import { allowWriting, inviteBear, useFriends } from '../friends'
import { inviteNews, type Called } from '../phone/news'
import { FriendRow } from '../screens/FriendRow'
import { copyText } from '../screens/Lobby'
import { browser, socketUrl } from '../session/platform'
import { makeRoom } from '../server'
import { knowsRoom, lastRoom, rememberRoom, setLastRoom, token } from '../storage'
import { askToWrite, initData, inTelegram, loadBot, shareInTelegram, telegramInvite } from '../telegram'
import { useOnline } from '../useOnline'
import './bear.css'
import { OnlineBear, type OnlineState } from './online'
import { Riding } from './Riding'
import { sound } from './sound'
import { partName, T } from './text'

const toGames = () => navigate('/games')
/** Its own mark keeps a room apart from rooms of other games. */
const seatMark = (code: string) => `b_${code}`

/** The room of a rider who asked to go without friends: it sets off at once, and only once. */
let alone: string | null = null

async function newRoom(): Promise<string> {
  const code = await makeRoom('/api/bear/rooms')
  rememberRoom(seatMark(code))
  return code
}

function Card({ title, text, testid, children }: { title: string; text: string; testid: string; children?: React.ReactNode }) {
  return (
    <main className="bear bear-start" data-testid={testid}>
      <div className="bear-card">
        <h1>{title}</h1>
        <p>{text}</p>
        {children}
        <button type="button" className="bear-plain" onClick={toGames}>
          {T.games}
        </button>
      </div>
    </main>
  )
}

function Connecting() {
  return <Card testid="bear-connecting" title={T.title} text={useOnline() ? T.connecting : T.offline} />
}

function Start() {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const last = lastRoom('bear')
  const create = async (withFriends: boolean) => {
    setBusy(true)
    setFailed(false)
    try {
      const code = await newRoom()
      alone = withFriends ? null : code
      navigate(`/bear/r/${code}`)
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }
  return (
    <Card testid="bear-start" title={T.title} text={failed ? T.createFailed : T.about}>
      <button type="button" className="bear-go" data-testid="bear-create" disabled={busy} onClick={() => create(true)}>
        {T.create}
      </button>
      <button type="button" className="bear-plain" data-testid="bear-alone" disabled={busy} onClick={() => create(false)}>
        {T.alone}
      </button>
      {last && (
        <button type="button" className="bear-plain" onClick={() => navigate(`/bear/r/${last}`)}>
          {T.back} {last}
        </button>
      )}
    </Card>
  )
}

function Lobby({ room, onStart, onSwap, onSplit, onLeave }: { room: BearSnapshot; onStart: () => void; onSwap: (on: boolean) => void; onSplit: (split: Split) => void; onLeave: () => void }) {
  const invitation = () => telegramInvite(room.code, undefined, 'b_')
  const [link, setLink] = useState(() => invitation() ?? `${location.origin}/bear/r/${room.code}`)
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
      const { nick, sent } = await inviteBear(ref, room.code)
      setCalled({ nick, sent })
    } catch {
      setFailed(true)
    }
    setCalling(false)
  }
  const news = inviteNews(failed, called, room.declined)
  const { parts } = room.players[room.you]
  return (
    <main className="bear bear-start" data-testid="bear-lobby">
      <div className="bear-card">
        <h1>{T.lobby}</h1>
        <ul>
          {room.players.map((p, i) => (
            <li key={i} className={p.online ? undefined : 'away'}>
              <Avatar index={p.avatar} photo={p.photo} size={36} />
              <span>
                <b>
                  {p.nick}
                  {i === room.you && ` (${T.you})`}
                </b>
                {p.online ? partName(p.parts) : T.away}
              </span>
            </li>
          ))}
        </ul>
        <p>
          {parts.some((p) => p.endsWith('Foot')) && `${T.how.feet} `}
          {parts.some((p) => p.endsWith('Hand')) && T.how.hands}
          {parts.includes('body') && T.how.body}
        </p>
        {news.length > 0 && (
          <p className="bear-news" role="status" data-testid="bear-call-news">
            {news.join('. ')}
          </p>
        )}
        <FriendRow friends={friends} title={T.callFriend} busy={calling} onPick={(f) => void call(f.ref)} />
        <p className="bear-note">{T.inviteHint}</p>
        <div className="bear-link">
          <input ref={field} readOnly value={link} data-testid="bear-link" aria-label={T.inviteLink} onFocus={(e) => e.target.select()} />
          <button type="button" className="bear-plain" onClick={share}>
            {copied ? T.copied : T.share}
          </button>
        </div>
        {room.you === room.host && room.players.length === 2 && (
          <div className="bear-split" role="group" aria-label={T.split}>
            <b>{T.split}</b>
            {(['halves', 'roles'] as const).map((way) => {
              const other = way === 'halves' ? 'roles' : 'halves'
              const on = room.split === 'both' || room.split === way
              // While they change places, both may be on; one always is.
              return (
                <label key={way}>
                  <input type={room.swap ? 'checkbox' : 'radio'} name="split" data-testid={`bear-${way}`} checked={on} onChange={() => onSplit(!room.swap ? way : room.split === 'both' ? other : on ? way : 'both')} />
                  <span>{T.ways[way]}</span>
                </label>
              )
            })}
          </div>
        )}
        {room.you === room.host && room.players.length > 1 && (
          <label className="bear-swap">
            <input type="checkbox" data-testid="bear-swap" checked={!!room.swap} onChange={(e) => onSwap(e.target.checked)} />
            <span>
              <b>{T.swap}</b>
              {room.players.length === 2 && room.split !== 'both' ? T.swapOne : T.swapHint}
            </span>
          </label>
        )}
        {room.you !== room.host && room.swap && <p data-testid="bear-swap-on">{T.swapOn}</p>}
        {room.you === room.host ? (
          <button type="button" className="bear-go" data-testid="bear-begin" onClick={onStart}>
            {room.players.length > 1 ? T.begin : T.alone}
          </button>
        ) : (
          <p role="status">{T.waitingHost(room.players[room.host]?.nick ?? '')}</p>
        )}
        <button type="button" className="bear-plain" onClick={onLeave}>
          {T.leave}
        </button>
      </div>
    </main>
  )
}

function Connected({ code }: { code: string }) {
  const [session, setSession] = useState<OnlineBear | null>(null)
  const [state, setState] = useState<OnlineState | null>(null)
  useEffect(() => {
    const next = new OnlineBear(socketUrl(`/api/bear/rooms/${code}/ws`), { token: token(), profile: myProfile(), tg: initData() }, browser)
    next.watch(setState)
    next.start()
    setSession(next)
    // So that friends can call this player next time.
    if (alone !== code) askToWrite(() => void allowWriting())
    return () => next.stop()
  }, [code])
  const phase = state?.room?.phase
  const home = !!state?.room?.ride && isHome(state.room.ride)
  const fatal = state?.fatal
  useEffect(() => {
    if (phase !== 'lobby' || alone !== code) return
    alone = null
    session?.send({ t: 'start' })
  }, [phase, code, session])
  // The way back, for a player who has left the room by accident.
  useEffect(() => {
    if (phase) setLastRoom('bear', code)
    if (phase === 'over' && home) (sound.arrived(), sound.cheer())
    if (fatal && fatal !== 'replaced') setLastRoom('bear', null)
  }, [phase, home, fatal, code])

  if (fatal) {
    const [title, text] = T[fatal === 'not_found' ? 'notFound' : fatal]
    return (
      <Card testid={`bear-${fatal}`} title={title} text={text}>
        {fatal === 'replaced' && (
          <button type="button" className="bear-go" onClick={() => session!.start()}>
            {T.playHere}
          </button>
        )}
      </Card>
    )
  }
  if (!session || !state?.room || (phase === 'lobby' && alone === code)) return <Connecting />
  const { room } = state
  const leave = () => {
    session.send({ t: 'leave' })
    setLastRoom('bear', null)
    navigate('/bear')
  }
  return (
    <>
      {phase !== 'lobby' ? (
        <Riding session={session} room={room} />
      ) : (
        <Lobby room={room} onStart={() => session.send({ t: 'start' })} onSwap={(on) => session.send({ t: 'swap', on })} onSplit={(split) => session.send({ t: 'split', split })} onLeave={leave} />
      )}
      {state.connection === 'lost' && (
        <div className="bear-lost" role="status">
          {T.reconnecting}
        </div>
      )}
    </>
  )
}

function Room({ code }: { code: string }) {
  const [joined, setJoined] = useState(() => {
    // In Telegram the invitation was the message: its button is the one tap.
    if (inTelegram()) rememberRoom(seatMark(code))
    return knowsRoom(seatMark(code))
  })
  const [profile] = useState(myProfile)
  if (joined) return <Connected code={code} />
  return (
    <Card testid="bear-invited" title={T.title} text={`${T.invited} ${T.about}`}>
      <div className="bear-you">
        <Avatar index={profile.avatar} photo={profile.photo} size={40} />
        <span>
          {T.youPlayAs} <b>{profile.nick}</b>
        </span>
      </div>
      <button
        type="button"
        className="bear-go"
        data-testid="bear-join"
        onClick={() => {
          rememberRoom(seatMark(code))
          setJoined(true)
        }}
      >
        {T.join}
      </button>
    </Card>
  )
}

/** The bot's menu leads here: a new room with the friend called into it. */
function CallFriend({ friend }: { friend: string }) {
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let gone = false
    newRoom()
      .then(async (code) => {
        // Without the message the room is still good: the link works.
        const invited = await inviteBear(friend, code).catch(() => null)
        if (!gone) navigate(`/bear/r/${code}`, { replace: true, state: invited && { invited: { nick: invited.nick, sent: invited.sent } } })
      })
      .catch(() => {
        if (!gone) setFailed(true)
      })
    return () => {
      gone = true
    }
  }, [friend])
  return failed ? <Card testid="bear-call-failed" title={T.title} text={T.createFailed} /> : <Connecting />
}

export default function BearApp({ code, friend }: { code?: string; friend?: string }) {
  if (code) return <Room key={code} code={code} />
  return friend ? <CallFriend key={friend} friend={friend} /> : <Start />
}
