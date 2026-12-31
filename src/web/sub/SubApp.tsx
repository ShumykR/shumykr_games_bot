/** Submarines. Loaded only when the player opens it. Against the computer it needs no network. */
import '@fontsource/sofia-sans-condensed/cyrillic-500.css'
import '@fontsource/sofia-sans-condensed/cyrillic-700.css'
import '@fontsource/sofia-sans-condensed/latin-500.css'
import '@fontsource/sofia-sans-condensed/latin-700.css'
import '@fontsource/sofia-sans-extra-condensed/cyrillic-800.css'
import '@fontsource/sofia-sans-extra-condensed/latin-800.css'
import { useEffect, useState } from 'react'
import type { Level } from '../../sub/bot'
import { navigate } from '../router'
import { lastRoom, read, write } from '../storage'
import boat from './boat.webp'
import { Debrief } from './Debrief'
import { Match, Placing } from './Match'
import { Menu, Rules } from './Menu'
import { CallFriend, newRoom, Room, toGames } from './Room'
import { LocalSub, savedMatch, type SubUpdate } from './session'
import './sub.css'
import { T } from './text'

function Start({ onStart, onRules }: { onStart: (session: LocalSub) => void; onRules: () => void }) {
  const [timer, setTimer] = useState(() => read('sub.timer') === '1')
  const [saved] = useState(savedMatch)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const last = lastRoom('sub')
  const create = async () => {
    setBusy(true)
    setFailed(false)
    try {
      navigate(`/sub/r/${await newRoom()}`)
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }
  const begin = (level: Level) => onStart(new LocalSub({ level, timer }))
  return (
    <main className="sub sub-start" data-testid="sub-start">
      <h1>{T.title}</h1>
      <img src={boat} alt="" />
      <div>
        <p role={failed ? 'status' : undefined}>{failed ? T.createFailed : T.about}</p>
        <button type="button" className="sub-ready" data-testid="sub-friends" disabled={busy} onClick={create}>
          {T.friends}
        </button>
        {last && (
          <button type="button" className="sub-choice brass" data-testid="sub-return" onClick={() => navigate(`/sub/r/${last}`)}>
            <b>
              {T.back} {last}
            </b>
          </button>
        )}
        <h2>{T.computer}</h2>
        {saved && (
          <button type="button" className="sub-choice brass" data-testid="sub-resume" onClick={() => onStart(new LocalSub({ level: saved.level, timer: saved.timer }, saved.state))}>
            <b>{T.resume}</b>
          </button>
        )}
        <div className="sub-pair">
          <button type="button" className="sub-choice brass" data-testid="sub-cadet" onClick={() => begin('cadet')}>
            <b>{T.cadet}</b>
            <small>{T.cadetNote}</small>
          </button>
          <button type="button" className="sub-choice brass" data-testid="sub-wolf" onClick={() => begin('wolf')}>
            <b>{T.wolf}</b>
            <small>{T.wolfNote}</small>
          </button>
        </div>
        <label className="sub-check">
          <input type="checkbox" checked={timer} onChange={(e) => (setTimer(e.target.checked), write('sub.timer', e.target.checked ? '1' : null))} />
          {T.timer}
        </label>
        <div className="sub-pair">
          <button type="button" className="sub-choice" onClick={onRules}>
            <b>{T.rules}</b>
          </button>
          <button type="button" className="sub-choice" onClick={toGames}>
            <b>{T.games}</b>
          </button>
        </div>
      </div>
    </main>
  )
}

function Playing({ session, onAgain, onLeave, onRules }: { session: LocalSub; onAgain: () => void; onLeave: () => void; onRules: () => void }) {
  const [update, setUpdate] = useState<SubUpdate | null>(null)
  const [menu, setMenu] = useState(false)
  const [ended, setEnded] = useState(false)
  useEffect(() => {
    const unwatch = session.watch(setUpdate)
    return () => {
      unwatch()
      session.stop()
    }
  }, [session])
  if (!update) return null
  const open = () => setMenu(true)
  return (
    <>
      {!update.view ? <Placing onPlace={(cell) => session.place(cell)} onMenu={open} /> : ended ? <Debrief view={update.view} onAgain={onAgain} onLeave={onLeave} /> : <Match {...update} view={update.view} onPut={(order, ready) => session.put(order, ready)} onMenu={open} onEnd={() => setEnded(true)} />}
      {menu && <Menu onClose={() => setMenu(false)} onRules={onRules} onLeave={onLeave} />}
    </>
  )
}

/** A match against the computer. */
function Alone() {
  const [session, setSession] = useState<LocalSub | null>(null)
  const [rules, setRules] = useState(false)
  return (
    <>
      {session ? (
        <Playing key={sessionId(session)} session={session} onRules={() => setRules(true)} onAgain={() => setSession(new LocalSub(session.options))} onLeave={() => setSession(null)} />
      ) : (
        <Start onStart={setSession} onRules={() => setRules(true)} />
      )}
      {rules && <Rules onClose={() => setRules(false)} />}
    </>
  )
}

export default function SubApp({ code, friend }: { code?: string; friend?: string }) {
  if (code) return <Room key={code} code={code} />
  return friend ? <CallFriend key={friend} friend={friend} /> : <Alone />
}

const ids = new WeakMap<LocalSub, number>()
let last = 0
/** A new match starts from clean screens. */
const sessionId = (session: LocalSub) => ids.get(session) ?? (ids.set(session, ++last), last)
