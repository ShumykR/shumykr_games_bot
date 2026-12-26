/** The broken phone. Loaded only when the player opens it. */
import { useEffect, useState } from 'react'
import { myProfile } from '../profile'
import { socketUrl, browser } from '../session/platform'
import { Dots, Offline, Screen } from '../screens/Screen'
import { knowsRoom, rememberRoom, token, write } from '../storage'
import { initData, inTelegram } from '../telegram'
import { useOnline } from '../useOnline'
import { PhoneNotice, toGames } from './common'
import { dropDraft } from './draft'
import { Lobby } from './Lobby'
import { Play } from './Play'
import { Reveal } from './Reveal'
import { PhoneSession, type PhoneState } from './session'
import { Invited, seatMark, Start } from './Start'
import { T } from './text'
import './phone.css'

function Connecting() {
  return (
    <Screen testid="connecting" onBack={toGames}>
      <p className="waiting-note">
        {T.connecting} <Dots />
      </p>
    </Screen>
  )
}

function Connected({ code }: { code: string }) {
  const [session, setSession] = useState<PhoneSession | null>(null)
  const [state, setState] = useState<PhoneState | null>(null)
  const online = useOnline()

  useEffect(() => {
    const next = new PhoneSession(socketUrl(`/api/phone/rooms/${code}/ws`), { token: token(), profile: myProfile(), tg: initData() }, browser)
    next.watch(setState)
    next.start()
    setSession(next)
    return () => next.stop()
  }, [code])

  const fatal = state?.fatal
  const phase = state?.room?.phase
  // The way back, for a player who has left the room by accident.
  useEffect(() => {
    if (phase) write('phone.room', code)
    if (phase === 'lobby' || phase === 'reveal') dropDraft()
    if (fatal === 'full' || fatal === 'not_found' || fatal === 'started') write('phone.room', null)
  }, [phase, fatal, code])

  if (fatal === 'replaced') {
    return <PhoneNotice testid="replaced" title={T.replaced[0]} text={T.replaced[1]} action={{ label: T.playHere, run: () => session!.start() }} />
  }
  if (fatal) {
    const [title, text] = T[fatal === 'not_found' ? 'notFound' : fatal]
    return <PhoneNotice testid={`phone-${fatal}`} title={title} text={text} />
  }
  if (!session || !state?.room) return online ? <Connecting /> : <Offline />
  const { room } = state
  const leave = () => {
    session.send({ t: 'leave' })
    write('phone.room', null)
    toGames()
  }
  return (
    <>
      {room.phase === 'lobby' && <Lobby room={room} onStart={() => session.send({ t: 'start' })} onLeave={leave} />}
      {room.phase === 'play' && <Play key={room.task!.step} room={room} endsAt={state.endsAt!} onPut={(value, ready) => session.put(value, ready)} />}
      {room.phase === 'reveal' && <Reveal room={room} entries={state.entries} onNext={() => session.send({ t: 'next' })} onAgain={() => session.send({ t: 'again' })} />}
      {state.connection !== 'ok' && <div className="banner">{T.reconnecting}</div>}
    </>
  )
}

function Room({ code }: { code: string }) {
  const [joined, setJoined] = useState(() => {
    // In Telegram the invitation was the message: its button is the one tap.
    if (inTelegram()) rememberRoom(seatMark(code))
    return knowsRoom(seatMark(code))
  })
  if (joined) return <Connected code={code} />
  return (
    <Invited
      onJoin={() => {
        rememberRoom(seatMark(code))
        setJoined(true)
      }}
    />
  )
}

export default function PhoneApp({ code }: { code?: string; friend?: string }) {
  return code ? <Room key={code} code={code} /> : <Start />
}
