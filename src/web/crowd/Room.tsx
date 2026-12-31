/** A room of friends: gathering, three rounds with the points between them, and who has won. */
import { useEffect, useRef, useState } from 'react'
import { CROWD_ROUNDS, FILL, MAX_CROWD, type CrowdSnapshot } from '../../shared/crowdProtocol'
import { Avatar } from '../avatars'
import { allowWriting, inviteCrowd, useFriends } from '../friends'
import { inviteNews, type Called } from '../phone/news'
import { myProfile } from '../profile'
import { navigate } from '../router'
import { FriendRow } from '../screens/FriendRow'
import { copyText } from '../screens/Lobby'
import { makeRoom } from '../server'
import { browser, socketUrl } from '../session/platform'
import { knowsRoom, rememberRoom, setLastRoom, token } from '../storage'
import { askToWrite, initData, inTelegram, loadBot, shareInTelegram, telegramInvite } from '../telegram'
import { useOnline } from '../useOnline'
import { OnlineCrowd, type OnlineState } from './online'
import { Card, Points, sorted, type Row } from './Points'
import { Stage } from './Stage'
import { T } from './text'

/** Its own mark keeps a room apart from rooms of other games. */
const seatMark = (code: string) => `c_${code}`

export async function newRoom(): Promise<string> {
  const code = await makeRoom('/api/crowd/rooms')
  rememberRoom(seatMark(code))
  return code
}

const ToGames = () => (
  <button type="button" className="plain" onClick={() => navigate('/games')}>
    {T.games}
  </button>
)

function Lobby({ room, send, onLeave }: { room: CrowdSnapshot; send: OnlineCrowd['send']; onLeave: () => void }) {
  const invitation = () => telegramInvite(room.code, undefined, 'c_')
  const [link, setLink] = useState(() => invitation() ?? `${location.origin}/crowd/r/${room.code}`)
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
      const { nick, sent } = await inviteCrowd(ref, room.code)
      setCalled({ nick, sent })
    } catch {
      setFailed(true)
    }
    setCalling(false)
  }
  const news = inviteNews(failed, called, room.declined)
  const hosts = room.you === room.host
  const most = Math.max(0, FILL - room.players.length)
  const enough = room.players.length + room.bots > 1
  return (
    <Card title={T.lobby} testid="crowd-lobby">
      <ul className="crowd-list">
        {room.players.map((p, i) => (
          <li key={i} className={p.online ? undefined : 'away'}>
            <Avatar index={p.avatar} photo={p.photo} size={34} />
            <b>
              {p.nick}
              {i === room.you && ` (${T.you.toLowerCase()})`}
              {!p.online && `, ${T.away}`}
            </b>
          </li>
        ))}
      </ul>
      {news.length > 0 && (
        <p className="crowd-news" role="status">
          {news.join('. ')}
        </p>
      )}
      {room.players.length < MAX_CROWD && (
        <>
          <FriendRow friends={friends} title={T.callFriend} busy={calling} onPick={(f) => void call(f.ref)} />
          <p className="crowd-note">{T.inviteHint}</p>
          <div className="crowd-link">
            <input ref={field} readOnly value={link} data-testid="crowd-link" aria-label={T.inviteLink} onFocus={(e) => e.target.select()} />
            <button type="button" className="plain" onClick={share}>
              {copied ? T.copied : T.share}
            </button>
          </div>
        </>
      )}
      {hosts && most > 0 && (
        <div className="crowd-bots" role="group" aria-label={T.bots}>
          <span>
            <b>{T.bots}</b>
            {T.botsHint}
          </span>
          <button type="button" className="plain" aria-label={T.fewer} disabled={room.bots === 0} onClick={() => send({ t: 'bots', n: room.bots - 1 })}>
            −
          </button>
          <strong data-testid="crowd-bots">{room.bots}</strong>
          <button type="button" className="plain" aria-label={T.more} disabled={room.bots >= most} onClick={() => send({ t: 'bots', n: room.bots + 1 })}>
            +
          </button>
        </div>
      )}
      {!hosts && room.bots > 0 && <p className="crowd-note">{T.botsOn(room.bots)}</p>}
      {hosts ? (
        <>
          {!enough && <p role="status">{T.alone}</p>}
          <button type="button" data-testid="crowd-begin" disabled={!enough} onClick={() => send({ t: 'start' })}>
            {T.begin}
          </button>
        </>
      ) : (
        <p role="status">{T.waitingHost(room.players[room.host]?.nick ?? '')}</p>
      )}
      <button type="button" className="plain" onClick={onLeave}>
        {T.leave}
      </button>
    </Card>
  )
}

function Between({ room, send }: { room: CrowdSnapshot; send: OnlineCrowd['send'] }) {
  const { names = [], results = [], players } = room
  const over = room.phase === 'over'
  const rows: Row[] = names.map((n, seat) => ({ seat, name: n.nick, you: n.player === room.you, bot: n.bot, result: results[seat], total: n.total }))
  players.forEach((p, i) => {
    if (!names.some((n) => n.player === i)) rows.push({ name: p.nick, you: i === room.you, total: p.total })
  })
  sorted(rows)
  const best = rows.filter((r) => r.total === rows[0].total)
  const mine = room.me === undefined ? null : results[room.me]
  const title = over ? T.winner(best.map((r) => (r.you ? T.you : r.name)), best[0].you) : mine ? T.ending[mine.end ?? 'late'] : T.closed
  const hosts = room.you === room.host
  return (
    <Card title={title} testid={over ? 'crowd-final' : 'crowd-pause'} folds>
      <p className="crowd-note">{T.round(room.round + 1, CROWD_ROUNDS)}</p>
      <Points rows={rows} nameOf={(seat) => names[seat]?.nick ?? ''} me={room.me} match />
      {!!room.likes?.length && <p className="crowd-note">{T.likes}</p>}
      {over ? (
        <div className="crowd-two">
          <button type="button" data-testid="crowd-again" onClick={() => send({ t: 'again' })}>
            {T.again}
          </button>
          <ToGames />
        </div>
      ) : hosts ? (
        <button type="button" data-testid="crowd-next" onClick={() => send({ t: 'next' })}>
          {T.next}
        </button>
      ) : (
        <p role="status">{T.waitingNext(players[room.host]?.nick ?? '')}</p>
      )}
    </Card>
  )
}

function Connected({ code }: { code: string }) {
  const [session, setSession] = useState<OnlineCrowd | null>(null)
  const [state, setState] = useState<OnlineState | null>(null)
  const online = useOnline()
  useEffect(() => {
    const next = new OnlineCrowd(socketUrl(`/api/crowd/rooms/${code}/ws`), { token: token(), profile: myProfile(), tg: initData() }, browser)
    next.watch(setState)
    next.start()
    setSession(next)
    // So that friends can call this player next time.
    askToWrite(() => void allowWriting())
    return () => next.stop()
  }, [code])
  const phase = state?.room?.phase
  const fatal = state?.fatal
  // The way back, for a player who has left the room by accident.
  useEffect(() => {
    if (phase) setLastRoom('crowd', code)
    if (fatal && fatal !== 'replaced') setLastRoom('crowd', null)
  }, [phase, fatal, code])

  const card = () => {
    if (fatal) {
      const [title, text] = T[fatal === 'not_found' ? 'notFound' : fatal]
      return (
        <Card title={title} testid={`crowd-${fatal}`}>
          <p>{text}</p>
          {fatal === 'replaced' && (
            <button type="button" onClick={() => session!.start()}>
              {T.playHere}
            </button>
          )}
          <ToGames />
        </Card>
      )
    }
    if (!session || !state?.room)
      return (
        <Card title={T.title}>
          <p role="status">{online ? T.connecting : T.offline}</p>
          <ToGames />
        </Card>
      )
    const { room } = state
    const leave = () => {
      session.send({ t: 'leave' })
      setLastRoom('crowd', null)
      navigate('/crowd')
    }
    if (room.phase === 'lobby') return <Lobby room={room} send={session.send} onLeave={leave} />
    if (room.phase !== 'round') return <Between room={room} send={session.send} />
    return (
      <Card title={T.late[0]} testid="crowd-late">
        <p role="status">{T.late[1]}</p>
        <ToGames />
      </Card>
    )
  }
  const round = state?.room?.round ?? 0
  return (
    <>
      <Stage game={fatal ? null : (state?.round ?? null)} night={round === CROWD_ROUNDS - 1} title={T.round(round + 1, CROWD_ROUNDS)}>
        {card}
      </Stage>
      {state?.connection === 'lost' && !fatal && (
        <div className="crowd-lost" role="status">
          {T.reconnecting}
        </div>
      )}
    </>
  )
}

export function Room({ code }: { code: string }) {
  const [joined, setJoined] = useState(() => {
    // In Telegram the invitation was the message: its button is the one tap.
    if (inTelegram()) rememberRoom(seatMark(code))
    return knowsRoom(seatMark(code))
  })
  const [profile] = useState(myProfile)
  if (joined) return <Connected code={code} />
  return (
    <Stage game={null}>
      {() => (
        <Card title={T.title} testid="crowd-invited">
          <p>
            {T.invited} {T.about}
          </p>
          <div className="crowd-you">
            <Avatar index={profile.avatar} photo={profile.photo} size={38} />
            <span>
              {T.youPlayAs} <b>{profile.nick}</b>
            </span>
          </div>
          <button
            type="button"
            data-testid="crowd-join"
            onClick={() => {
              rememberRoom(seatMark(code))
              setJoined(true)
            }}
          >
            {T.join}
          </button>
          <ToGames />
        </Card>
      )}
    </Stage>
  )
}
