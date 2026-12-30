/** A match with friends: the room, from the lobby to the debrief. */
import { useEffect, useState } from 'react'
import { allowWriting, inviteSub } from '../friends'
import { myProfile } from '../profile'
import { navigate } from '../router'
import { browser, socketUrl } from '../session/platform'
import { knowsRoom, rememberRoom, token, write } from '../storage'
import { askToWrite, initData, inTelegram } from '../telegram'
import { useOnline } from '../useOnline'
import { Avatar } from '../avatars'
import boat from './boat.webp'
import { BoatCrew, crewOf } from './Crew'
import { Debrief } from './Debrief'
import { Lobby } from './Lobby'
import { Match, Placing } from './Match'
import { Menu, Rules } from './Menu'
import { OnlineSub, type OnlineState } from './online'
import { T } from './text'

export const toGames = () => navigate('/games')
/** A room counts as joined once the player has said so; its own mark keeps it apart from rooms of other games. */
const seatMark = (code: string) => `s_${code}`

export async function newRoom(): Promise<string> {
  const response = await fetch('/api/sub/rooms', { method: 'POST' })
  if (!response.ok) throw new Error(`rooms: ${response.status}`)
  const { code } = (await response.json()) as { code: string }
  rememberRoom(seatMark(code))
  return code
}

export function You() {
  const [profile] = useState(myProfile)
  return (
    <div className="sub-you">
      <Avatar index={profile.avatar} photo={profile.photo} size={40} />
      <span>
        <small>{T.youPlayAs}</small>
        <strong>{profile.nick}</strong>
      </span>
      <button type="button" onClick={() => navigate('/profile', { state: { inApp: true } })}>
        {T.change}
      </button>
    </div>
  )
}

function Notice({ title, text, action, testid }: { title: string; text: string; action?: { label: string; run: () => void }; testid: string }) {
  return (
    <main className="sub sub-start" data-testid={testid}>
      <h1 className="small">{title}</h1>
      <img src={boat} alt="" />
      <div>
        <p>{text}</p>
        {action && (
          <button type="button" className="sub-ready" onClick={action.run}>
            {action.label}
          </button>
        )}
        <button type="button" className={action ? 'sub-choice brass' : 'sub-ready'} onClick={toGames}>
          {action ? <b>{T.games}</b> : T.games}
        </button>
      </div>
    </main>
  )
}

const Connecting = () => {
  const online = useOnline()
  return <Notice testid="sub-connecting" title={T.title} text={online ? T.connecting : T.offline} />
}

function Connected({ code }: { code: string }) {
  const [session, setSession] = useState<OnlineSub | null>(null)
  const [state, setState] = useState<OnlineState | null>(null)
  const [menu, setMenu] = useState(false)
  const [rules, setRules] = useState(false)
  const [ended, setEnded] = useState(0) // the round whose debrief is open
  const [left, setLeft] = useState(0) // the round whose debrief was closed

  useEffect(() => {
    const next = new OnlineSub(socketUrl(`/api/sub/rooms/${code}/ws`), { token: token(), profile: myProfile(), tg: initData() }, browser)
    next.watch(setState)
    next.start()
    setSession(next)
    // So that friends can call this player next time.
    askToWrite(() => void allowWriting())
    return () => next.stop()
  }, [code])

  const fatal = state?.fatal
  const phase = state?.room?.phase
  // The way back, for a player who has left the room by accident.
  useEffect(() => {
    if (phase) write('sub.room', code)
    if (fatal === 'full' || fatal === 'not_found' || fatal === 'started') write('sub.room', null)
    setMenu(false)
  }, [phase, fatal, code])

  if (fatal === 'replaced') return <Notice testid="replaced" title={T.replaced[0]} text={T.replaced[1]} action={{ label: T.playHere, run: () => session!.start() }} />
  if (fatal) {
    const [title, text] = T[fatal === 'not_found' ? 'notFound' : fatal]
    return <Notice testid={`sub-${fatal}`} title={title} text={text} />
  }
  if (!session || !state?.room) return <Connecting />
  const { room, match, round, endsAt } = state
  const me = room.players[room.you]
  const open = () => setMenu(true)
  const quit = () => {
    session.send({ t: 'leave' })
    write('sub.room', null)
    toGames()
  }

  const screen = () => {
    if (phase === 'place') {
      const crew = room.players.filter((p) => p.side === me.side)
      return (
        <Placing
          key={`place${round}`}
          given={{ mayPick: me.post === 0, cell: room.start, captain: crew.find((p) => p.post === 0)!.nick, endsAt: endsAt!, team: <BoatCrew room={room} side={me.side} /> }}
          onPlace={(cell) => session.send({ t: 'place', cell })}
          onMenu={open}
        />
      )
    }
    // Until the server opens the lobby the debrief stays, so that a lost message can be sent again.
    if (match && !(left === round && phase !== 'over')) {
      if (match.view.over && (ended === round || !state.watched)) {
        const again = () => {
          if (phase === 'over') session.send({ t: 'again' })
          setLeft(round)
        }
        return <Debrief view={match.view} onAgain={again} onLeave={toGames} />
      }
      const { turn } = match.view
      const crew = crewOf(room, state.signal, {
        onTrace: (at) => session.send({ t: 'trace', turn, at }),
        onMark: (cell) => session.send({ t: 'mark', turn, cell }),
        onSignal: (signal, heading) => session.send({ t: 'signal', signal, heading }),
      })
      return <Match key={`match${round}`} {...match} crew={crew} onPut={(order, ready) => session.send({ t: 'put', turn, order, ready })} onMenu={open} onEnd={() => setEnded(round)} />
    }
    if (phase !== 'lobby') return <Connecting />
    return <Lobby room={room} uneven={state.uneven} onSend={(msg) => session.send(msg)} onLeave={quit} onRules={() => setRules(true)} />
  }

  return (
    <>
      {screen()}
      {menu && (
        <Menu onClose={() => setMenu(false)} onRules={() => setRules(true)} onLeave={toGames} leaveNote={T.leaveRoomNote}>
          <BoatCrew room={room} side={me.side} />
        </Menu>
      )}
      {rules && <Rules onClose={() => setRules(false)} />}
      {state.connection !== 'ok' && (
        <div className="sub-lost" role="status">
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
  if (joined) return <Connected code={code} />
  return (
    <main className="sub sub-start" data-testid="sub-invited">
      <h1>{T.title}</h1>
      <img src={boat} alt="" />
      <div>
        <p>
          <strong>{T.invited}</strong> {T.about}
        </p>
        <You />
        <button
          type="button"
          className="sub-ready"
          data-testid="sub-join"
          onClick={() => {
            rememberRoom(seatMark(code))
            setJoined(true)
          }}
        >
          {T.join}
        </button>
        <button type="button" className="sub-choice" onClick={toGames}>
          <b>{T.games}</b>
        </button>
      </div>
    </main>
  )
}

/** /sub/play/REF: makes a room, calls the friend and goes there. The bot leads here. */
export function CallFriend({ friend }: { friend: string }) {
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let gone = false
    newRoom()
      .then(async (code) => {
        // Without the message the room is still good: the link works.
        const invited = await inviteSub(friend, code).catch(() => null)
        if (!gone) navigate(`/sub/r/${code}`, { replace: true, state: invited && { invited: { nick: invited.nick, sent: invited.sent } } })
      })
      .catch(() => {
        if (!gone) setFailed(true)
      })
    return () => {
      gone = true
    }
  }, [friend])
  return failed ? <Notice testid="sub-call-failed" title={T.title} text={T.createFailed} /> : <Connecting />
}
