/** The crowd at the fair. Loaded only when the player opens it. */
import '@fontsource/unbounded/cyrillic-700.css'
import '@fontsource/unbounded/latin-700.css'
import '@fontsource/nunito-sans/cyrillic-600.css'
import '@fontsource/nunito-sans/cyrillic-800.css'
import '@fontsource/nunito-sans/latin-600.css'
import '@fontsource/nunito-sans/latin-800.css'
import { useEffect, useState } from 'react'
import { inviteCrowd } from '../friends'
import { navigate } from '../router'
import { lastRoom, read, write } from '../storage'
import { useOnline } from '../useOnline'
import './crowd.css'
import { newRoom, Room } from './Room'
import { lots } from './scene'
import { LocalCrowd } from './session'
import { Stage } from './Stage'
import { Card, Points, sorted } from './Points'
import { T } from './text'

function Start({ seed, seconds }: { seed?: number; seconds?: number }) {
  const [shows, setShows] = useState<'menu' | 'rules' | 'solo'>('menu')
  const [game, setGame] = useState<LocalCrowd | null>(null)
  const [night, setNight] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const online = useOnline()
  const last = lastRoom('crowd')
  const create = async () => {
    setBusy(true)
    setFailed(false)
    try {
      navigate(`/crowd/r/${await newRoom()}`)
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }
  const begin = (dark: boolean) => {
    write('crowd.night', dark ? '1' : null)
    setNight(dark)
    setShows('menu')
    // Some guests have watched how the player walked the last time.
    setGame(new LocalCrowd(seed === undefined ? Math.random : lots(seed + 1), seconds, game?.habit))
  }
  const cards = () => {
    const results = game?.results()
    return (
      <>
        {!game && shows === 'rules' && (
          <Card title={T.how}>
            <ol>
              {T.rules.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ol>
            <button type="button" onClick={() => setShows('menu')}>
              {T.close}
            </button>
          </Card>
        )}
        {!game && shows === 'solo' && (
          <Card title={T.solo}>
            <p>{T.soloAbout}</p>
            <div className="crowd-two">
              <button type="button" data-testid="crowd-day" onClick={() => begin(false)}>
                {T.day}
              </button>
              <button type="button" data-testid="crowd-night" className="quiet" onClick={() => begin(true)}>
                {T.evening}
              </button>
            </div>
            <button type="button" className="plain" onClick={() => setShows('menu')}>
              {T.toStart}
            </button>
          </Card>
        )}
        {!game && shows === 'menu' && (
          <Card title={T.title}>
            <p role={failed ? 'alert' : undefined}>{failed ? T.createFailed : T.about}</p>
            <button type="button" data-testid="crowd-create" disabled={busy || !online} onClick={create}>
              {T.create}
            </button>
            <button type="button" className="quiet" data-testid="crowd-solo" onClick={() => setShows('solo')}>
              {T.solo}
            </button>
            {last && (
              <button type="button" className="plain" onClick={() => navigate(`/crowd/r/${last}`)}>
                {T.back} {last}
              </button>
            )}
            <div className="crowd-two">
              <button type="button" className="plain" onClick={() => setShows('rules')}>
                {T.how}
              </button>
              <button type="button" className="plain" onClick={() => navigate('/games')}>
                {T.games}
              </button>
            </div>
          </Card>
        )}
        {game && results && (
          <Card title={T.ending[results[game.me].end ?? 'late']} folds>
            <Points rows={sorted(results.map((result) => ({ seat: result.seat, name: game.nameOf(result.seat), you: result.seat === game.me, result, total: result.points })))} nameOf={(seat) => game.nameOf(seat)} me={game.me} />
            <div className="crowd-two">
              <button type="button" data-testid="crowd-again" onClick={() => begin(read('crowd.night') === '1')}>
                {T.again}
              </button>
              <button type="button" className="plain" onClick={() => navigate('/games')}>
                {T.games}
              </button>
            </div>
          </Card>
        )}
      </>
    )
  }
  return (
    <Stage game={game} night={night}>
      {cards}
    </Stage>
  )
}

/** The bot's menu leads here: a new room with the friend called into it. */
function CallFriend({ friend }: { friend: string }) {
  const [failed, setFailed] = useState(false)
  const online = useOnline()
  useEffect(() => {
    let gone = false
    newRoom()
      .then(async (code) => {
        // Without the message the room is still good: the link works.
        const invited = await inviteCrowd(friend, code).catch(() => null)
        if (!gone) navigate(`/crowd/r/${code}`, { replace: true, state: invited && { invited: { nick: invited.nick, sent: invited.sent } } })
      })
      .catch(() => {
        if (!gone) setFailed(true)
      })
    return () => {
      gone = true
    }
  }, [friend])
  return (
    <Stage game={null}>
      {() => (
        <Card title={T.title}>
          <p role="status">{failed ? T.createFailed : online ? T.connecting : T.offline}</p>
          <button type="button" className="plain" onClick={() => navigate('/games')}>
            {T.games}
          </button>
        </Card>
      )}
    </Stage>
  )
}

export default function CrowdApp({ code, friend, seed, seconds }: { code?: string; friend?: string; seed?: number; seconds?: number }) {
  if (code) return <Room key={code} code={code} />
  return friend ? <CallFriend key={friend} friend={friend} /> : <Start seed={seed} seconds={seconds} />
}
