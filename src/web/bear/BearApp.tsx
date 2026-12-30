/** The bear on a bicycle. Loaded only when the player opens it. For now it is reached by its address only. */
import '@fontsource/dela-gothic-one/cyrillic-400.css'
import '@fontsource/dela-gothic-one/latin-400.css'
import '@fontsource/fira-sans-condensed/cyrillic-500.css'
import '@fontsource/fira-sans-condensed/cyrillic-700.css'
import '@fontsource/fira-sans-condensed/latin-500.css'
import '@fontsource/fira-sans-condensed/latin-700.css'
import { useEffect, useRef, useState } from 'react'
import type { BearSnapshot } from '../../shared/bearProtocol'
import { Avatar } from '../avatars'
import { myProfile } from '../profile'
import { navigate } from '../router'
import { copyText } from '../screens/Lobby'
import { browser, socketUrl } from '../session/platform'
import { knowsRoom, read, rememberRoom, token, write } from '../storage'
import { initData } from '../telegram'
import { useOnline } from '../useOnline'
import './bear.css'
import { OnlineBear, type OnlineState } from './online'
import { Riding } from './Riding'
import { partName, T } from './text'

const toGames = () => navigate('/games')
/** Its own mark keeps a room apart from rooms of other games. */
const seatMark = (code: string) => `b_${code}`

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
  const last = read('bear.room')
  const create = async () => {
    setBusy(true)
    setFailed(false)
    try {
      const response = await fetch('/api/bear/rooms', { method: 'POST' })
      if (!response.ok) throw new Error(`rooms: ${response.status}`)
      const { code } = (await response.json()) as { code: string }
      rememberRoom(seatMark(code))
      navigate(`/bear/r/${code}`)
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }
  return (
    <Card testid="bear-start" title={T.title} text={failed ? T.createFailed : T.about}>
      <button type="button" className="bear-go" data-testid="bear-create" disabled={busy} onClick={create}>
        {T.create}
      </button>
      {last && (
        <button type="button" className="bear-plain" onClick={() => navigate(`/bear/r/${last}`)}>
          {T.back} {last}
        </button>
      )}
    </Card>
  )
}

function Lobby({ room, onStart, onLeave }: { room: BearSnapshot; onStart: () => void; onLeave: () => void }) {
  const link = `${location.origin}/bear/r/${room.code}`
  const field = useRef<HTMLInputElement>(null)
  const [copied, setCopied] = useState(false)
  const copy = async () => setCopied(await copyText(link, field.current))
  const share = async () => {
    if (!navigator.share) return copy()
    try {
      await navigator.share({ title: T.title, text: T.shareText, url: link })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') await copy()
    }
  }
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
        <p className="bear-note">{T.inviteHint}</p>
        <div className="bear-link">
          <input ref={field} readOnly value={link} data-testid="bear-link" aria-label={T.inviteLink} onFocus={(e) => e.target.select()} />
          <button type="button" className="bear-plain" onClick={share}>
            {copied ? T.copied : T.share}
          </button>
        </div>
        {room.you === room.host ? (
          <button type="button" className="bear-go" data-testid="bear-begin" onClick={onStart}>
            {T.begin}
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
    return () => next.stop()
  }, [code])
  const phase = state?.room?.phase
  const fatal = state?.fatal
  // The way back, for a player who has left the room by accident.
  useEffect(() => {
    if (phase) write('bear.room', code)
    if (fatal && fatal !== 'replaced') write('bear.room', null)
  }, [phase, fatal, code])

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
  if (!session || !state?.room) return <Connecting />
  const { room } = state
  const leave = () => {
    session.send({ t: 'leave' })
    write('bear.room', null)
    navigate('/bear')
  }
  return (
    <>
      {phase === 'ride' ? (
        <Riding session={session} room={room} />
      ) : phase === 'lobby' ? (
        <Lobby room={room} onStart={() => session.send({ t: 'start' })} onLeave={leave} />
      ) : (
        <Card testid="bear-over" title={T.arrived} text={T.result(room.ride!.cargo, room.ride!.falls, Math.round(room.ride!.t))}>
          <button type="button" className="bear-go" data-testid="bear-again" onClick={() => session.send({ t: 'again' })}>
            {T.again}
          </button>
        </Card>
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
  const [joined, setJoined] = useState(() => knowsRoom(seatMark(code)))
  const [profile] = useState(myProfile)
  if (joined) return <Connected code={code} />
  return (
    <Card testid="bear-invited" title={T.title} text={`${T.invited} ${T.about}`}>
      <div className="bear-you">
        <Avatar index={profile.avatar} photo={profile.photo} size={40} />
        <span>
          {T.youPlayAs} <b>{profile.nick}</b>
        </span>
        <button type="button" className="bear-plain" onClick={() => navigate('/profile', { state: { inApp: true } })}>
          {T.change}
        </button>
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

export default function BearApp({ code }: { code?: string }) {
  return code ? <Room key={code} code={code} /> : <Start />
}
