/** The chains, one step at a time, the same for everyone. */
import { useEffect, useRef } from 'react'
import type { Entry } from '../../phone/types'
import type { PhoneSnapshot } from '../../shared/phoneProtocol'
import { Avatar } from '../avatars'
import { Screen } from '../screens/Screen'
import { Picture } from './Canvas'
import { toGames } from './common'
import { T } from './text'

export function Reveal({ room, entries, onNext, onAgain }: { room: PhoneSnapshot; entries: Entry[]; onNext: () => void; onAgain: () => void }) {
  const { chain, chains, count, length } = room.reveal!
  const isHost = room.you === room.host
  const all = chain === chains - 1 && count === length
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
        !isHost ? (
          <p className="waiting-note">{T.turning(room.players[room.host].nick)}</p>
        ) : all ? (
          <button type="button" className="primary" data-testid="phone-again" onClick={onAgain}>
            {T.again}
          </button>
        ) : (
          <button type="button" className="primary" data-testid="phone-next" onClick={onNext}>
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
