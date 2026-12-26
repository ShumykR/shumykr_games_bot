/** One step of the match: write, draw or guess, against the clock. */
import { useEffect, useRef, useState } from 'react'
import type { Drawing } from '../../phone/draw'
import { TEXT_MAX, type Value } from '../../phone/types'
import type { PhoneSnapshot } from '../../shared/phoneProtocol'
import { Picture } from './Canvas'
import { savedDraft, saveDraft } from './draft'
import { Editor } from './Editor'
import { T } from './text'

const SEND_EVERY_MS = 5000
/** With this little left the draft goes to the server, whose clock allows a little more. */
const LAST_MS = 1000

interface Props {
  room: PhoneSnapshot
  endsAt: number
  onPut: (value: Value, ready: boolean) => void
}

/** Mounted anew for every step. */
export function Play({ room, endsAt, onPut }: Props) {
  const task = room.task!
  const ready = room.players[room.you].ready
  const [first] = useState<Value>(() => savedDraft(room.code, task) ?? task.draft ?? (task.kind === 'draw' ? [] : ''))
  const value = useRef(first)
  const [text, setText] = useState(typeof first === 'string' ? first : '')
  const dirty = useRef(JSON.stringify(first) !== JSON.stringify(task.draft ?? (task.kind === 'draw' ? [] : '')))
  const [left, setLeft] = useState(() => endsAt - Date.now())

  const readyNow = useRef(ready)
  readyNow.current = ready
  const flush = useRef(() => {})
  flush.current = () => {
    if (!dirty.current) return
    dirty.current = false
    onPut(value.current, readyNow.current)
  }

  const change = (next: Value) => {
    value.current = next
    dirty.current = true
    saveDraft(room.code, task, next)
  }

  useEffect(() => {
    flush.current()
    const often = setInterval(() => flush.current(), SEND_EVERY_MS)
    const hidden = () => document.visibilityState === 'hidden' && flush.current()
    document.addEventListener('visibilitychange', hidden)
    return () => {
      clearInterval(often)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [])

  useEffect(() => {
    let sent = false
    const id = setInterval(() => {
      const ms = endsAt - Date.now()
      setLeft(ms)
      if (ms <= LAST_MS && !sent) {
        sent = true
        flush.current()
      }
    }, 250)
    return () => clearInterval(id)
  }, [endsAt])

  // At zero the editor lays down the stroke under the finger (its effect runs first), and that goes too.
  const up = left <= 0
  useEffect(() => {
    if (up) flush.current()
  }, [up])

  const toggle = () => {
    dirty.current = false
    onPut(value.current, !ready)
  }
  const busy = room.players.filter((p) => !p.ready && p.online).map((p) => p.nick)
  const seconds = Math.max(0, Math.ceil(left / 1000))
  return (
    <main className="phone-play" data-testid="phone-play">
      <header>
        <span data-testid="phone-step">
          {task.step + 1} / {task.steps}
        </span>
        <strong className={seconds <= 10 ? 'phone-timer late' : 'phone-timer'} role="timer">
          {seconds}
        </strong>
        <button type="button" className="primary" data-testid="phone-ready" disabled={!ready && task.kind !== 'draw' && !text.trim()} onClick={toggle}>
          {ready ? T.edit : T.ready}
        </button>
      </header>
      <p className="phone-task">{ready ? T.waitingFor(busy) : task.kind === 'draw' ? <>{T.draw} <strong>{task.prompt as string}</strong></> : T[task.kind]}</p>
      {task.kind === 'draw' ? (
        <Editor initial={first as Drawing} disabled={ready || up} onChange={change} />
      ) : (
        <div className="phone-writing">
          {task.kind === 'guess' && (
            <div className="phone-paper small">
              <Picture ops={task.prompt as Drawing} testid="phone-prompt" />
            </div>
          )}
          <textarea
            data-testid="phone-text"
            rows={2}
            maxLength={TEXT_MAX}
            placeholder={task.kind === 'write' ? T.writeHint : T.guessHint}
            disabled={ready || up}
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              change(e.target.value)
            }}
          />
        </div>
      )}
    </main>
  )
}
