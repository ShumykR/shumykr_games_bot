/** The chains, one step at a time, the same for everyone. */
import { useEffect, useRef, useState } from 'react'
import type { Entry } from '../../phone/types'
import type { PhoneSnapshot } from '../../shared/phoneProtocol'
import { Avatar } from '../avatars'
import { Screen } from '../screens/Screen'
import { Picture } from './Canvas'
import { toGames } from './common'
import { T } from './text'

const AGAIN_AFTER_MS = 1500
const RETRY_TAP_MS = 3000

export function Reveal({ room, entries, onNext, onAgain }: { room: PhoneSnapshot; entries: Entry[]; onNext: () => void; onAgain: () => void }) {
  const { chain, chains, count, length, takeoverIn } = room.reveal!
  const isHost = room.you === room.host
  const all = chain === chains - 1 && count === length
  // Which page the last tap asked to leave; the button waits for the answer.
  const page = `${chain}.${count}`
  const [asked, setAsked] = useState('')
  // A host who has stepped away must not leave everyone else waiting.
  const [abandoned, setAbandoned] = useState(false)
  // «Again» comes where «next» was: not at once, so that a second tap does not throw the album away.
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    setAbandoned(false)
    setSettled(false)
    setAsked('')
    const takeover = setTimeout(() => setAbandoned(true), takeoverIn)
    const settle = setTimeout(() => setSettled(true), AGAIN_AFTER_MS)
    return () => {
      clearTimeout(takeover)
      clearTimeout(settle)
    }
  }, [page])
  const newest = useRef<HTMLLIElement>(null)
  // With braces: newer browsers return a promise here, which React would take for a clean-up.
  useEffect(() => {
    newest.current?.scrollIntoView({ block: 'nearest' })
  }, [entries])
  return (
    <Screen
      title={T.chain(chain + 1, chains)}
      testid="phone-reveal"
      onBack={toGames}
      footer={
        !isHost && !abandoned ? (
          <p className="waiting-note">{T.turning(room.players[room.host].nick)}</p>
        ) : all ? (
          <button type="button" className="primary" data-testid="phone-again" disabled={!settled} onClick={onAgain}>
            {T.again}
          </button>
        ) : (
          <button
            type="button"
            className="primary"
            data-testid="phone-next"
            disabled={asked === page}
            onClick={() => {
              setAsked(page)
              onNext()
              // A lost message must not leave the button dead.
              setTimeout(() => setAsked(''), RETRY_TAP_MS)
            }}
          >
            {T.next}
          </button>
        )
      }
    >
      <ol className="phone-chain">
        {entries.map((e, i) => {
          const author = e.by === null ? null : room.players[e.by]
          return (
            <li key={`${chain}.${i}`} ref={i === entries.length - 1 ? newest : null} className="card phone-entry">
              <small>
                {author && <Avatar index={author.avatar} size={24} />}
                {author?.nick ?? T.game} {T.did[e.kind]}
                {e.auto && ` · ${T.late}`}
              </small>
              {typeof e.value === 'string' ? (
                <p>{e.value}</p>
              ) : (
                <div className="phone-paper small">
                  <Picture ops={e.value} />
                </div>
              )}
            </li>
          )
        })}
      </ol>
    </Screen>
  )
}
