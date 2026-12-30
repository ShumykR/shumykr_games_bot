/** Submarines. Loaded only when the player opens it. So far against the computer alone. */
import '@fontsource/sofia-sans-condensed/cyrillic-500.css'
import '@fontsource/sofia-sans-condensed/cyrillic-700.css'
import '@fontsource/sofia-sans-condensed/latin-500.css'
import '@fontsource/sofia-sans-condensed/latin-700.css'
import '@fontsource/sofia-sans-extra-condensed/cyrillic-800.css'
import '@fontsource/sofia-sans-extra-condensed/latin-800.css'
import { useEffect, useState } from 'react'
import type { Level } from '../../sub/bot'
import { navigate } from '../router'
import { read, write } from '../storage'
import boat from './boat.webp'
import { Debrief } from './Debrief'
import { Match, Placing } from './Match'
import { LocalSub, savedMatch, type SubUpdate } from './session'
import { isMuted, setMuted } from './sound'
import './sub.css'
import { RULES, T } from './text'

function Rules({ onClose }: { onClose: () => void }) {
  return (
    <div className="sub-overlay" role="dialog" aria-modal="true" aria-label={T.rules} data-testid="sub-rules">
      <h2>{T.rules}</h2>
      <div className="sub-rules">
        {RULES.map(([title, text]) => (
          <section key={title}>
            <h3>{title}</h3>
            <p>{text}</p>
          </section>
        ))}
      </div>
      <button type="button" className="sub-ready" onClick={onClose}>
        {T.close}
      </button>
    </div>
  )
}

function Menu({ onClose, onRules, onLeave }: { onClose: () => void; onRules: () => void; onLeave: () => void }) {
  const [quiet, setQuiet] = useState(isMuted)
  return (
    <div className="sub-overlay menu" role="dialog" aria-modal="true" aria-label={T.menu} data-testid="sub-menu" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div>
        <button type="button" className="sub-ready" onClick={onClose}>
          {T.goOn}
        </button>
        <button type="button" className="sub-choice" onClick={onRules}>
          <b>{T.rules}</b>
        </button>
        <button type="button" className="sub-choice" onClick={() => (setMuted(!quiet), setQuiet(!quiet))}>
          <b>{T.sound}</b>
          <small>{quiet ? T.off : T.on}</small>
        </button>
        <button type="button" className="sub-choice" onClick={onLeave}>
          <b>{T.leave}</b>
          <small>{T.leaveNote}</small>
        </button>
      </div>
    </div>
  )
}

function Start({ onStart, onRules }: { onStart: (session: LocalSub) => void; onRules: () => void }) {
  const [timer, setTimer] = useState(() => read('sub.timer') === '1')
  const [saved] = useState(savedMatch)
  const begin = (level: Level) => onStart(new LocalSub({ level, timer }))
  return (
    <main className="sub sub-start" data-testid="sub-start">
      <h1>{T.title}</h1>
      <img src={boat} alt="" />
      <div>
        <p>{T.about}</p>
        {saved && (
          <button type="button" className="sub-ready" data-testid="sub-resume" onClick={() => onStart(new LocalSub({ level: saved.level, timer: saved.timer }, saved.state))}>
            {T.resume}
          </button>
        )}
        <button type="button" className="sub-choice brass" data-testid="sub-cadet" onClick={() => begin('cadet')}>
          <b>{T.cadet}</b>
          <small>{T.cadetNote}</small>
        </button>
        <button type="button" className="sub-choice brass" data-testid="sub-wolf" onClick={() => begin('wolf')}>
          <b>{T.wolf}</b>
          <small>{T.wolfNote}</small>
        </button>
        <label className="sub-check">
          <input type="checkbox" checked={timer} onChange={(e) => (setTimer(e.target.checked), write('sub.timer', e.target.checked ? '1' : null))} />
          {T.timer}
        </label>
        <div className="sub-pair">
          <button type="button" className="sub-choice" onClick={onRules}>
            <b>{T.rules}</b>
          </button>
          <button type="button" className="sub-choice" onClick={() => navigate('/games')}>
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
  const over = !!update?.view?.over
  // The last blast is seen on the chart first.
  useEffect(() => {
    if (!over) return
    const timer = setTimeout(() => setEnded(true), 2000)
    return () => clearTimeout(timer)
  }, [over])
  if (!update) return null
  const open = () => setMenu(true)
  return (
    <>
      {!update.view ? <Placing onPlace={(cell) => session.place(cell)} onMenu={open} /> : ended ? <Debrief view={update.view} onAgain={onAgain} onLeave={onLeave} /> : <Match {...update} view={update.view} session={session} onMenu={open} />}
      {menu && <Menu onClose={() => setMenu(false)} onRules={onRules} onLeave={onLeave} />}
    </>
  )
}

export default function SubApp() {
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

const ids = new WeakMap<LocalSub, number>()
let last = 0
/** A new match starts from clean screens. */
const sessionId = (session: LocalSub) => ids.get(session) ?? (ids.set(session, ++last), last)
