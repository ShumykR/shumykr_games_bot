/** The rules and the menu, over any screen of the game. */
import { useState, type ReactNode } from 'react'
import { isMuted, setMuted } from './sound'
import { RULES, T } from './text'

export function Rules({ onClose }: { onClose: () => void }) {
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

export function Menu({ onClose, onRules, onLeave, leaveNote = T.leaveNote, children }: { onClose: () => void; onRules: () => void; onLeave: () => void; leaveNote?: string; children?: ReactNode }) {
  const [quiet, setQuiet] = useState(isMuted)
  return (
    <div className="sub-overlay menu" role="dialog" aria-modal="true" aria-label={T.menu} data-testid="sub-menu" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div>
        {children}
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
          <small>{leaveNote}</small>
        </button>
      </div>
    </div>
  )
}
