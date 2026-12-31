/** The railway on a carpet. Loaded only when the player opens it. */
import '@fontsource/balsamiq-sans/cyrillic-400.css'
import '@fontsource/balsamiq-sans/cyrillic-700.css'
import '@fontsource/balsamiq-sans/latin-400.css'
import '@fontsource/balsamiq-sans/latin-700.css'
import { useEffect, useRef, useState } from 'react'
import { ROADS, type TownId } from '../../rail/field'
import { medals } from '../../rail/medals'
import { pointsOf } from '../../rail/points'
import { missing, type Ride, type Tool } from '../../rail/ride'
import { seeded } from '../../rail/seed'
import type { RailSnapshot } from '../../shared/railProtocol'
import { Avatar } from '../avatars'
import { allowWriting, inviteRail, useFriends } from '../friends'
import { inviteNews, type Called } from '../phone/news'
import { myProfile } from '../profile'
import { navigate } from '../router'
import { FriendRow } from '../screens/FriendRow'
import { copyText } from '../screens/Lobby'
import { makeRoom } from '../server'
import { browser, socketUrl } from '../session/platform'
import { knowsRoom, lastRoom, rememberRoom, setLastRoom, token } from '../storage'
import { askToWrite, initData, inTelegram, loadBot, shareInTelegram, telegramInvite } from '../telegram'
import { useOnline } from '../useOnline'
import { OnlineRail, type OnlineState } from './online'
import './rail.css'
import { RoadMap } from './RoadMap'
import { LocalRail, type Game } from './session'
import { Recipe, Stage } from './Stage'
import { T } from './text'

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
const HASTE = 1.4
/** Its own mark keeps a room apart from rooms of other games. */
const seatMark = (code: string) => `k_${code}`

async function newRoom(): Promise<string> {
  const code = await makeRoom('/api/rail/rooms')
  rememberRoom(seatMark(code))
  return code
}

function Card({ title, testid, children }: { title: string; testid?: string; children: React.ReactNode }) {
  return (
    <section className="rail-card rail-plank" data-testid={testid}>
      <h1>{title}</h1>
      {children}
    </section>
  )
}
const Games = () => (
  <button type="button" className="plain" onClick={() => navigate('/games')}>
    {T.games}
  </button>
)
function Rules({ onClose }: { onClose: () => void }) {
  return (
    <Card title={T.how}>
      <ol>
        {T.rules.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ol>
      <button type="button" onClick={onClose}>
        {T.close}
      </button>
    </Card>
  )
}
/** Over the empty carpet: what has to be said before a room is there. */
function Notice({ title, text, testid, children }: { title: string; text: string; testid: string; children?: React.ReactNode }) {
  return (
    <Stage game={null}>
      {() => (
        <Card title={title} testid={testid}>
          <p>{text}</p>
          {children}
          <Games />
        </Card>
      )}
    </Stage>
  )
}
const Connecting = () => <Notice testid="rail-connecting" title={T.title} text={useOnline() ? T.connecting : T.offline} />

/** A ride with the computer's helper, and the way to the friends. */
function Alone({ seed }: { seed?: number }) {
  const [game, setGame] = useState<LocalRail | null>(null)
  const [haste, setHaste] = useState(1)
  const [road, setRoad] = useState<TownId>('rivne')
  const [rules, setRules] = useState(false)
  const [solo, setSolo] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const last = lastRoom('rail')
  const begin = (pace: number) => {
    setHaste(pace)
    setGame(new LocalRail(seed === undefined ? Math.random : seeded(seed), pace, road))
  }
  const create = async () => {
    setBusy(true)
    setFailed(false)
    try {
      navigate(`/rail/r/${await newRoom()}`)
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }
  const card = (r: Ride | null) => {
    if (!r && rules) return <Rules onClose={() => setRules(false)} />
    if (!r && solo)
      return (
        <Card title={T.alone}>
          <p>{T.aloneHint}</p>
          <FirstRoad road={road} onPick={setRoad} />
          <button type="button" data-testid="rail-solo" onClick={() => begin(1)}>
            {T.start}
          </button>
          <button type="button" className="blue" data-testid="rail-fast" onClick={() => begin(HASTE)}>
            {T.fast}
            <small>{T.fastHint}</small>
          </button>
          <button type="button" className="plain" onClick={() => setSolo(false)}>
            {T.leave}
          </button>
        </Card>
      )
    if (!r)
      return (
        <Card title={T.title}>
          <p role="status">{failed ? T.createFailed : T.about}</p>
          <Recipe wood={1} iron={1} rail={1} make={1} lack={null} plain />
          <p className="rail-small">{T.recipeAbout}</p>
          <button type="button" data-testid="rail-create" disabled={busy} onClick={() => void create()}>
            {T.create}
          </button>
          <button type="button" className="blue" data-testid="rail-alone" onClick={() => setSolo(true)}>
            {T.alone}
          </button>
          {last && (
            <button type="button" className="plain" onClick={() => navigate(`/rail/r/${last}`)}>
              {T.back} {last}
            </button>
          )}
          <div className="rail-two">
            <button type="button" className="plain" onClick={() => setRules(true)}>
              {T.how}
            </button>
            <Games />
          </div>
        </Card>
      )
    if (r.phase === 'station') return <Station ride={r} onChoose={({ tool, road }) => game!.choose(tool!, road)} />
    return (
      <End ride={r}>
        <button type="button" data-testid="rail-again" onClick={() => begin(haste)}>
          {T.again}
        </button>
      </End>
    )
  }
  return <Stage game={game}>{card}</Stage>
}

type Choice = { tool?: Tool; road?: TownId }
/** One thing for the road and the way to go; friends choose both together. */
function Station({ ride, room, onChoose }: { ride: Ride; room?: RailSnapshot; onChoose: (choice: Choice) => void }) {
  const left = room?.vote?.left
  const [seconds, setSeconds] = useState(20)
  useEffect(() => {
    if (left === undefined) return
    const until = Date.now() + left
    const count = () => setSeconds(Math.max(0, Math.ceil((until - Date.now()) / 1000)))
    count()
    const timer = setInterval(count, 250)
    return () => clearInterval(timer)
  }, [left])
  const roads = ride.roads ?? []
  // Alone the choice is kept here until it is whole.
  const [own, setOwn] = useState<Choice>({})
  const by = room?.vote?.by ?? []
  const byRoad = room?.vote?.roads ?? []
  const mine: Choice = room ? { tool: by[room.you] ?? undefined, road: byRoad[room.you] ?? undefined } : own
  const votes = room ? room.players[room.you].unit !== undefined : true
  const choose = (choice: Choice) => {
    if (room) return onChoose(choice)
    const next = { ...own, ...choice }
    setOwn(next)
    if (next.tool && (next.road || roads.length < 2)) onChoose(next)
  }
  const voters = (for_: (seat: number) => boolean) => {
    const seats = room?.players.map((_, seat) => seat).filter(for_) ?? []
    return seats.length > 0 && <span className="rail-votes">{seats.map((seat) => <Avatar key={seat} index={room!.players[seat].avatar} photo={room!.players[seat].photo} size={22} />)}</span>
  }
  return (
    <Card title={T.town[ride.towns[ride.leg]]}>
      {ride.full && <RoadMap towns={ride.towns} done={ride.leg + 1} open={roads} />}
      {roads.length > 1 && (
        <>
          <p>{votes ? T.where : T.hint.watch}</p>
          <div className="rail-roads">
            {roads.map((road) => (
              <button type="button" key={road} className="plain" disabled={!votes} aria-pressed={mine.road === road} data-testid="rail-road" onClick={() => choose({ road })}>
                {T.town[road]}
                <small>{T.land[road]}</small>
                {voters((seat) => byRoad[seat] === road)}
              </button>
            ))}
          </div>
        </>
      )}
      {roads.length === 1 && <p>{T.onward} {T.land[roads[0]].replace(/^./, (c) => c.toUpperCase())}.</p>}
      <p>{!room ? T.offer : votes ? T.vote : T.hint.watch}</p>
      {ride.offer.map((tool, i) => (
        <button type="button" key={tool} className={['', 'blue', 'green'][i]} disabled={!votes} aria-pressed={mine.tool === tool} data-testid="rail-tool" onClick={() => choose({ tool })}>
          {T.tool[tool][0]}
          <small>{T.tool[tool][1]}</small>
          {voters((seat) => by[seat] === tool)}
        </button>
      ))}
      {room && <p className="rail-small">{T.voteLeft(seconds)}</p>}
    </Card>
  )
}

/** The first town, chosen before the ride. */
function FirstRoad({ road, onPick }: { road: TownId; onPick?: (road: TownId) => void }) {
  return (
    <div className="rail-roads" role="group" aria-label={T.first}>
      {ROADS.lviv.map((r) => (
        <button type="button" key={r} className="plain" disabled={!onPick} aria-pressed={r === road} data-testid={`rail-first-${r}`} onClick={() => onPick?.(r)}>
          {T.through[r]}
          <small>{T.land[r]}</small>
        </button>
      ))}
    </div>
  )
}

function End({ ride: r, room, children }: { ride: Ride; room?: RailSnapshot; children: React.ReactNode }) {
  const given = medals(r.units)
  const people = room ? room.players.flatMap((p) => (p.unit === undefined || !r.units[p.unit] ? [] : [{ p, medal: given[p.unit] }])) : [{ p: null, medal: given[0] }]
  return (
    <Card title={r.phase === 'won' ? T.won : T.lost}>
      {r.full && <RoadMap towns={r.towns} done={r.phase === 'won' ? r.leg + 1 : r.leg} />}
      <p className="rail-points" data-testid="rail-points">
        {T.points(pointsOf(r))}
      </p>
      {!!r.parcels && <p>{T.times(r.parcels)}</p>}
      <p>{r.phase === 'won' ? T.wonAbout(r.laid, clock(r.t), r.crashes) : T.lostAbout(r.laid, missing(r))}</p>
      <ul className="rail-medals">
        {people.map(({ p, medal }, i) => (
          <li key={i}>
            {p && <Avatar index={p.avatar} photo={p.photo} size={34} />}
            <span>
              <b>
                {p && `${p.nick}: `}
                {T.medal[medal][0]}
              </b>
              <small>{T.medal[medal][1]}</small>
            </span>
          </li>
        ))}
      </ul>
      {room?.best !== undefined && <p className="rail-small">{T.best(room.best)}</p>}
      {children}
      <Games />
    </Card>
  )
}

function Lobby({ room, send, onLeave }: { room: RailSnapshot; send: OnlineRail['send']; onLeave: () => void }) {
  const invitation = () => telegramInvite(room.code, undefined, 'k_')
  const [link, setLink] = useState(() => invitation() ?? `${location.origin}/rail/r/${room.code}`)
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
      const { nick, sent } = await inviteRail(ref, room.code)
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
    <Card title={T.lobby} testid="rail-lobby">
      <ul className="rail-crew">
        {room.players.map((p, i) => (
          <li key={i} className={p.online ? undefined : 'away'}>
            <Avatar index={p.avatar} photo={p.photo} size={34} />
            <span>
              <b>
                {p.nick}
                {i === room.you && ` (${T.you})`}
              </b>
              <small>{!p.online ? T.away : p.old ? T.old : T.looks[i]}</small>
            </span>
          </li>
        ))}
      </ul>
      {room.best !== undefined && <p className="rail-small">{T.best(room.best)}</p>}
      {news.length > 0 && (
        <p role="status" data-testid="rail-call-news">
          {news.join('. ')}
        </p>
      )}
      <FriendRow friends={friends} title={T.callFriend} busy={calling} onPick={(f) => void call(f.ref)} />
      <p className="rail-small">{T.inviteHint(friends.length > 0)}</p>
      <div className="rail-link">
        <input ref={field} readOnly value={link} data-testid="rail-link" aria-label={T.inviteLink} onFocus={(e) => e.target.select()} />
        <button type="button" className="blue" onClick={() => void share()}>
          {copied ? T.copied : T.share}
        </button>
      </div>
      {room.players.some((p) => p.old) ? <p className="rail-small">{T.oldHint}</p> : <FirstRoad road={room.road ?? 'rivne'} onPick={host ? (road) => send({ t: 'set', road }) : undefined} />}
      {host && room.players.length < 3 && (
        <label className="rail-check">
          <input type="checkbox" data-testid="rail-helper" checked={room.helper} onChange={(e) => send({ t: 'set', helper: e.target.checked })} />
          <span>
            <b>{T.helper}</b>
            <small>{T.helperHint}</small>
          </span>
        </label>
      )}
      {host && (
        <label className="rail-check">
          <input type="checkbox" checked={room.fast} onChange={(e) => send({ t: 'set', fast: e.target.checked })} />
          <span>
            <b>{T.fast}</b>
            <small>{T.fastHint}</small>
          </span>
        </label>
      )}
      {host ? (
        <button type="button" data-testid="rail-begin" onClick={() => send({ t: 'start' })}>
          {T.start}
        </button>
      ) : (
        <p role="status">{T.waitingHost(room.players[room.host]?.nick ?? '')}</p>
      )}
      <div className="rail-two">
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

function Connected({ code }: { code: string }) {
  const [session, setSession] = useState<OnlineRail | null>(null)
  const [state, setState] = useState<OnlineState | null>(null)
  useEffect(() => {
    const next = new OnlineRail(socketUrl(`/api/rail/rooms/${code}/ws`), { token: token(), profile: myProfile(), tg: initData() }, browser)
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
    if (phase) setLastRoom('rail', code)
    if (fatal && fatal !== 'replaced') setLastRoom('rail', null)
  }, [phase, fatal, code])

  if (fatal) {
    const [title, text] = T[fatal === 'not_found' ? 'notFound' : fatal]
    return (
      <Notice testid={`rail-${fatal}`} title={title} text={text}>
        {fatal === 'replaced' && (
          <button type="button" onClick={() => session!.start()}>
            {T.playHere}
          </button>
        )}
      </Notice>
    )
  }
  if (!session || !state?.room) return <Connecting />
  const { room } = state
  const leave = () => {
    session.send({ t: 'leave' })
    setLastRoom('rail', null)
    navigate('/rail')
  }
  const game: Game | null = room.phase === 'lobby' ? null : state.ride
  return (
    <>
      <Stage game={game}>
        {(r) =>
          !r ? (
            <Lobby room={room} send={session.send} onLeave={leave} />
          ) : r.phase === 'station' ? (
            <Station ride={r} room={room} onChoose={(choice) => session.send({ t: 'vote', ...choice })} />
          ) : r.phase !== 'ride' ? (
            <End ride={r} room={room}>
              <button type="button" data-testid="rail-again" onClick={() => session.send({ t: 'again' })}>
                {T.toLobby}
              </button>
            </End>
          ) : null
        }
      </Stage>
      {state.connection === 'lost' && (
        <div className="rail-lost rail-plank" role="status">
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
    <Notice testid="rail-invited" title={T.title} text={`${T.invited} ${T.about}`}>
      <div className="rail-you">
        <Avatar index={profile.avatar} photo={profile.photo} size={40} />
        <span>
          {T.youPlayAs} <b>{profile.nick}</b>
        </span>
      </div>
      <button
        type="button"
        data-testid="rail-join"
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

/** The bot's menu leads here: a new room with the friend called into it. */
function CallFriend({ friend }: { friend: string }) {
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let gone = false
    newRoom()
      .then(async (code) => {
        // Without the message the room is still good: the link works.
        const invited = await inviteRail(friend, code).catch(() => null)
        if (!gone) navigate(`/rail/r/${code}`, { replace: true, state: invited && { invited: { nick: invited.nick, sent: invited.sent } } })
      })
      .catch(() => {
        if (!gone) setFailed(true)
      })
    return () => {
      gone = true
    }
  }, [friend])
  return failed ? <Notice testid="rail-call-failed" title={T.title} text={T.createFailed} /> : <Connecting />
}

export default function RailApp({ code, friend, seed }: { code?: string; friend?: string; seed?: number }) {
  if (code) return <Room key={code} code={code} />
  return friend ? <CallFriend key={friend} friend={friend} /> : <Alone seed={seed} />
}
