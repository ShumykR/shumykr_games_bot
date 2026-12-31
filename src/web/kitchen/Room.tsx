/** The kitchens of friends: all cook at the same time, each in the kitchen of the one before. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { APPRENTICE, resultFrom } from '../../kitchen/party'
import { newKitchen } from '../../kitchen/stove'
import type { KitchenSnapshot } from '../../shared/kitchenProtocol'
import { Avatar } from '../avatars'
import { allowWriting, inviteKitchen, useFriends } from '../friends'
import { inviteNews, type Called } from '../phone/news'
import { myProfile } from '../profile'
import { navigate } from '../router'
import { FriendRow } from '../screens/FriendRow'
import { copyText } from '../screens/Lobby'
import { browser, socketUrl } from '../session/platform'
import { knowsRoom, rememberRoom, setLastRoom, token } from '../storage'
import { askToWrite, initData, inTelegram, loadBot, shareInTelegram, telegramInvite } from '../telegram'
import { useOnline } from '../useOnline'
import { Brief, Card, End, Games, Head, Leave, Lid, Mute, Replay, Rules, Verdict } from './cards'
import { OnlineKitchen, type OnlineState } from './online'
import { sound } from './sound'
import { Stage, type Pictures, type View } from './Stage'
import { T } from './text'

/** Its own mark keeps a room apart from rooms of other games. */
export const seatMark = (code: string) => `z_${code}`
const nothing = () => {}

/** Over an empty kitchen: what has to be said before a room is there. */
export function Notice({ title, text, testid, children }: { title: string; text: string; testid: string; children?: React.ReactNode }) {
  const [view] = useState<View>(() => ({ k: 'still', kitchen: newKitchen() }))
  return (
    <Stage view={view} onPictures={nothing}>
      <Card title={title} testid={testid}>
        <p>{text}</p>
        {children}
        <Games />
      </Card>
    </Stage>
  )
}
export const Connecting = () => <Notice testid="kitchen-connecting" title={T.title} text={useOnline() ? T.connecting : T.offline} />

/** Whole seconds until a moment of this phone's clock. */
function useLeft(until: number | null): number {
  const count = () => (until === null ? 0 : Math.max(0, Math.ceil((until - Date.now()) / 1000)))
  const [left, setLeft] = useState(count)
  useEffect(() => {
    setLeft(count())
    const timer = setInterval(() => setLeft(count()), 250)
    return () => clearInterval(timer)
  }, [until])
  return left
}
const Left = ({ until }: { until: number | null }) => <p className="kit-small">{T.goesOn(useLeft(until))}</p>

/** This player is ready; the others are not. */
function Waiting({ room, until }: { room: KitchenSnapshot; until: number | null }) {
  const slow = room.players.filter((p) => p.online && !p.ready)
  return (
    <Card title={T.waiting} testid="kitchen-waiting">
      <ul className="kit-crew">
        {slow.map((p, i) => (
          <li key={i}>
            <Avatar index={p.avatar} photo={p.photo} size={32} />
            <b>{p.nick}</b>
          </li>
        ))}
      </ul>
      <Left until={until} />
    </Card>
  )
}

function Lobby({ room, alone, send, onLeave }: { room: KitchenSnapshot; alone: boolean; send: OnlineKitchen['send']; onLeave: () => void }) {
  const invitation = () => telegramInvite(room.code, undefined, 'z_')
  const [link, setLink] = useState(() => invitation() ?? `${location.origin}/kitchen/r/${room.code}`)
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
  const [rules, setRules] = useState(false)
  const call = async (ref: string) => {
    setCalling(true)
    setFailed(false)
    try {
      const { nick, sent } = await inviteKitchen(ref, room.code)
      setCalled({ nick, sent })
    } catch {
      setFailed(true)
    }
    setCalling(false)
  }
  if (rules) return <Rules onClose={() => setRules(false)} />
  const news = inviteNews(failed, called, room.declined)
  const host = room.you === room.host
  return (
    <Card title={T.lobby} testid="kitchen-lobby">
      <ul className="kit-crew">
        {room.players.map((p, i) => (
          <li key={i} className={p.online ? undefined : 'away'}>
            <Avatar index={p.avatar} photo={p.photo} size={32} />
            <span>
              <b>{p.nick}</b>
              {(i === room.you || !p.online || p.old) && <small>{!p.online ? T.away : p.old ? T.old : T.youToo}</small>}
            </span>
          </li>
        ))}
      </ul>
      {room.best !== undefined && <p className="kit-small">{T.best(room.best)}</p>}
      {news.length > 0 && (
        <p role="status" data-testid="kitchen-call-news">
          {news.join('. ')}
        </p>
      )}
      <FriendRow friends={friends} title={T.callFriend} busy={calling} onPick={(f) => void call(f.ref)} />
      <p className="kit-small">{T.inviteHint(friends.length > 0)}</p>
      <div className="kit-link">
        <input ref={field} readOnly value={link} data-testid="kitchen-link" aria-label={T.inviteLink} onFocus={(e) => e.target.select()} />
        <button type="button" className="blue" onClick={() => void share()}>
          {copied ? T.copied : T.share}
        </button>
      </div>
      {room.players.length < 3 && (
        <label className="kit-check">
          <input type="checkbox" data-testid="kitchen-apprentice" disabled={!host} checked={room.apprentice} onChange={(e) => send({ t: 'set', apprentice: e.target.checked })} />
          <span>
            <b>{T.apprentice}</b>
            <small>{T.apprenticeHint}</small>
          </span>
        </label>
      )}
      {room.players.some((p) => p.old) && <p className="kit-small">{T.oldHint}</p>}
      {alone && <p role="alert">{T.needFriend}</p>}
      {host ? (
        <button type="button" data-testid="kitchen-begin" onClick={() => send({ t: 'start' })}>
          {T.start}
        </button>
      ) : (
        <p role="status">{T.waitingHost(room.players[room.host]?.nick ?? '')}</p>
      )}
      <div className="kit-two">
        <button type="button" className="plain" onClick={() => setRules(true)}>
          {T.how}
        </button>
        <button type="button" className="plain" onClick={onLeave}>
          {T.leave}
        </button>
      </div>
    </Card>
  )
}

/** A party in progress. The screen changes with the step, and not with every message. */
function Party({ room, until, alone, session, onLeave }: { room: KitchenSnapshot; until: number | null; alone: boolean; session: OnlineKitchen; onLeave: () => void }) {
  const { phase, n, work, show, you, host } = room
  const [pictures, setPictures] = useState<Pictures>({})
  const [turn, setTurn] = useState(0)
  const [slip, setSlip] = useState('')
  /** The replay of this dish is over on this phone. */
  const [seen, setSeen] = useState(-1)
  const names = (cook: number) => (cook === you ? null : cook === APPRENTICE ? T.apprentice : (room.players[cook]?.nick ?? ''))
  const result = useMemo(() => (show?.order ? resultFrom(show.order, show.shifts!) : null), [show?.dish, show?.order])
  const replays = show?.step === 'replay' && seen !== show.dish
  const step = phase === 'show' ? `show ${show!.dish} ${show!.step} ${replays}` : `${phase} ${n}`

  const view = useMemo((): View => {
    if (phase === 'shift' && work)
      return {
        k: 'shift', kitchen: work.kitchen, seconds: room.seconds, until: until ?? undefined, acts: work.acts, ...(work.order ? { teach: work.order } : {}),
        onActs: (acts) => session.acts(n, acts),
        onEnd: (acts, seconds) => {
          sound.bell()
          session.acts(n, acts, seconds)
        },
      }
    if (phase === 'show' && replays) return { k: 'replay', result: result!, onShift: (t) => (setTurn(t), setSlip('')), onSlip: setSlip, onEnd: () => setSeen(show!.dish) }
    if (phase === 'show') return { k: 'plate', vessel: result ? result.kitchen[result.pot] : newKitchen().pot, open: !!result }
    return { k: 'still', kitchen: work?.kitchen ?? newKitchen() }
  }, [step])

  useEffect(() => {
    if (phase === 'brief') {
      setSeen(-1)
      sound.door()
    } else if (phase === 'show' && show!.step === 'lid') sound.bell()
    else if (phase === 'show' && show!.step === 'verdict') sound.lid(result!.stars)
  }, [step])

  // A silent host does not hold the others up.
  const [late, setLate] = useState(false)
  useEffect(() => {
    setLate(false)
    if (!show || you === host) return
    const timer = setTimeout(() => setLate(true), show.takeoverIn + 200)
    return () => clearTimeout(timer)
  }, [step, you === host])
  const turns = you === host || late
  const waits = <p role="status">{T.hostTurns(room.players[host]?.nick ?? '')}</p>
  const go = (replay?: true) => session.send({ t: 'next', dish: show!.dish, from: show!.step, ...(replay ? { replay } : {}) })

  const over = () => {
    const ready = room.players[you].ready
    switch (phase) {
      case 'lobby':
        return <Lobby room={room} alone={alone} send={session.send} onLeave={onLeave} />
      case 'brief':
        if (ready) return <Waiting room={room} until={until} />
        return (
          <Brief order={work!.order} before={work!.before === null ? '' : (names(work!.before) ?? T.you)} note={work!.note} last={work!.last} pictures={pictures} onGo={() => session.send({ t: 'ready', n })}>
            <Left until={until} />
          </Brief>
        )
      case 'shift':
        return ready ? <Waiting room={room} until={until} /> : <Head key={n} full={room.full} order={work!.order} note={work!.note} pictures={pictures} />
      case 'note':
        if (ready) return <Waiting room={room} until={until} />
        return (
          <Leave key={n} asks={!work!.order} last={work!.last} options={work!.options ?? []} onDone={(note, guess) => session.send({ t: 'note', n, note, ...(guess ? { guess } : {}) })}>
            <Left until={until} />
          </Leave>
        )
      case 'show': {
        const s = show!
        if (s.step === 'lid')
          return (
            <Lid dish={s.dish} of={s.of} by={names(s.last.cook)} guess={s.last.guess}>
              {turns ? (
                <button type="button" data-testid="kitchen-open" onClick={() => go()}>
                  {T.open}
                </button>
              ) : (
                waits
              )}
            </Lid>
          )
        if (replays) return <Replay order={result!.order} shifts={result!.shifts} turn={turn} slip={slip} names={names} pictures={pictures} onSkip={() => setSeen(s.dish)} />
        return (
          <Verdict result={result!}>
            {!turns && waits}
            {turns && s.step === 'verdict' && (
              <button type="button" className="blue" data-testid="kitchen-replay" onClick={() => go(true)}>
                {T.how2}
              </button>
            )}
            {turns && (
              <button type="button" data-testid="kitchen-further" onClick={() => go()}>
                {s.dish === s.of - 1 ? T.finish : T.nextDish}
              </button>
            )}
          </Verdict>
        )
      }
      case 'end':
        return (
          <End bill={room.bill!} medals={room.medals?.map((medal, i) => ({ medal, who: <span className="who"><Avatar index={room.players[i].avatar} photo={room.players[i].photo} size={32} />{room.players[i].nick}</span> }))}>
            {room.best !== undefined && <p className="kit-small">{T.best(room.best)}</p>}
            <button type="button" data-testid="kitchen-again" onClick={() => session.send({ t: 'again' })}>
              {T.toLobby}
            </button>
            <Games />
          </End>
        )
    }
  }
  return (
    <Stage view={view} full={room.full || phase === 'lobby'} onPictures={setPictures}>
      {over()}
      {phase !== 'shift' && !replays && <Mute />}
    </Stage>
  )
}

function Connected({ code }: { code: string }) {
  const [session, setSession] = useState<OnlineKitchen | null>(null)
  const [state, setState] = useState<OnlineState | null>(null)
  useEffect(() => {
    const next = new OnlineKitchen(socketUrl(`/api/kitchen/rooms/${code}/ws`), { token: token(), profile: myProfile(), tg: initData() }, browser)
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
    if (phase) setLastRoom('kitchen', code)
    if (fatal && fatal !== 'replaced') setLastRoom('kitchen', null)
  }, [phase, fatal, code])

  if (fatal) {
    const [title, text] = T[fatal === 'not_found' ? 'notFound' : fatal]
    return (
      <Notice testid={`kitchen-${fatal}`} title={title} text={text}>
        {fatal === 'replaced' && (
          <button type="button" onClick={() => session!.start()}>
            {T.playHere}
          </button>
        )}
      </Notice>
    )
  }
  if (!session || !state?.room) return <Connecting />
  const leave = () => {
    session.send({ t: 'leave' })
    setLastRoom('kitchen', null)
    navigate('/kitchen')
  }
  return (
    <>
      <Party room={state.room} until={state.until} alone={state.alone} session={session} onLeave={leave} />
      {state.connection === 'lost' && (
        <div className="kit-lost" role="status">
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
    <Notice testid="kitchen-invited" title={T.title} text={`${T.invited} ${T.about}`}>
      <div className="kit-you">
        <Avatar index={profile.avatar} photo={profile.photo} size={40} />
        <span>
          {T.youPlayAs} <b>{profile.nick}</b>
        </span>
      </div>
      <button
        type="button"
        data-testid="kitchen-join"
        onClick={() => {
          rememberRoom(seatMark(code))
          setJoined(true)
        }}
      >
        {T.join}
      </button>
    </Notice>
  )
}
