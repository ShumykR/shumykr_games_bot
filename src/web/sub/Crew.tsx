/** What only a crew needs: who works what, the short signals, the two boats of the lobby. */
import type { Signal, SubCrew, SubPlayer, SubSnapshot } from '../../shared/subProtocol'
import { POSTS, STATIONS, type Station } from '../../sub/crew'
import { HEADINGS, type Cell, type Heading, type Side } from '../../sub/types'
import { Avatar } from '../avatars'
import type { OnlineState } from './online'
import { SHORT, T } from './text'

/** What the instruments know of the crew. Without it one player works everything. */
export interface Crew {
  shared: SubCrew
  you: number
  size: number
  nick(player: number): string
  mine(station: Station): boolean
  holder(station: Station): string
  working: boolean // the player has an instrument this turn
  ready: boolean
  waiting: string[] // mates who are not ready
  signal: OnlineState['signal']
  onTrace(at: [number, number]): void
  onMark(cell: Cell | null): void
  onSignal(signal: Signal, heading?: Heading): void
}

const mates = (room: SubSnapshot, side: Side) => room.players.map((p, i) => ({ ...p, i })).filter((p) => p.side === side).sort((a, b) => a.post - b.post)
export const tasks = (size: number, post: number) => POSTS[size][post].map((s) => T.station[s]).join(', ')

export function crewOf(room: SubSnapshot, signal: OnlineState['signal'], act: Pick<Crew, 'onTrace' | 'onMark' | 'onSignal'>): Crew | undefined {
  const { crew: shared, you } = room
  if (!shared) return undefined
  const crew = mates(room, room.players[you].side)
  const works = (i: number) => STATIONS.some((s) => shared.duty[s] === i)
  return {
    shared,
    you,
    size: crew.length,
    signal,
    nick: (i) => room.players[i].nick,
    mine: (station) => shared.duty[station] === you,
    holder: (station) => room.players[shared.duty[station]].nick,
    working: works(you),
    ready: shared.ready.includes(you),
    waiting: crew.filter((p) => p.i !== you && p.online && works(p.i) && !shared.ready.includes(p.i)).map((p) => p.nick),
    ...act,
  }
}

export const BoatSign = ({ foe }: { foe: boolean }) => (
  <svg className={`sub-sign${foe ? ' foe' : ''}`} viewBox="0 0 12 12" aria-hidden="true">
    <path d={foe ? 'M6 1L11.500 11H.5Z' : 'M6 0L11 6L6 12L1 6Z'} />
  </svg>
)

/** One boat and its crew. With `onSwap` and `onBoard` the player can change their post and boat. */
export function BoatCrew({ room, side, onSwap, onBoard }: { room: SubSnapshot; side: Side; onSwap?: (player: number) => void; onBoard?: () => void }) {
  const crew = mates(room, side)
  const ours = room.players[room.you].side === side
  const about = (p: SubPlayer & { i: number }) => [p.i === room.you && T.you, p.i === room.host && T.host, !p.online && T.away].filter(Boolean).join(', ')
  return (
    <section className={`sub-crew${ours ? ' ours' : ''}`} data-testid={`sub-crew-${side}`}>
      <h3>
        {/* As in the match: the own boat is the diamond, the enemy the triangle. */}
        <BoatSign foe={!ours} />
        {T.boats[side]}
        <small>{crew.length} / 4</small>
      </h3>
      {crew.map((p) => (
        <div key={p.i} className={`sub-mate${p.online ? '' : ' away'}`} data-post={p.post}>
          <Avatar index={p.avatar} photo={p.photo} size={36} />
          <span>
            <strong>
              {p.nick} {about(p) && <em>{about(p)}</em>}
            </strong>
            <small>
              {T.posts[p.post]}: {tasks(crew.length, p.post)}
            </small>
          </span>
          {ours && onSwap && p.i !== room.you && (
            <button type="button" onClick={() => onSwap(p.i)} aria-label={T.swapWith(p.nick)}>
              {T.swap}
            </button>
          )}
        </div>
      ))}
      {!ours && onBoard && crew.length < 4 && (
        <button type="button" className="sub-choice" data-testid="sub-board" onClick={onBoard}>
          <b>{T.board}</b>
        </button>
      )}
    </section>
  )
}

/** Four short signals and a mark on the chart: enough for a crew that does not talk. */
export function Signals({ onSignal, onMark, onClose }: { onSignal: Crew['onSignal']; onMark: () => void; onClose: () => void }) {
  const send = (signal: Signal, heading?: Heading) => {
    onSignal(signal, heading)
    onClose()
  }
  return (
    <div className="sub-overlay menu" role="dialog" aria-modal="true" aria-label={T.signals} data-testid="sub-signals" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div>
        <div className="sub-triple">
          {(['fire', 'quiet', 'up'] as const).map((s) => (
            <button key={s} type="button" className="sub-choice" data-signal={s} onClick={() => send(s)}>
              <b>{T.signal[s]}</b>
            </button>
          ))}
        </div>
        <p>{T.signalThere}</p>
        <div className="sub-four">
          {HEADINGS.map((h) => (
            <button key={h} type="button" className="sub-choice" data-signal={`there${h}`} onClick={() => send('there', h)}>
              <b>{SHORT[h]}</b>
            </button>
          ))}
        </div>
        <button type="button" className="sub-choice brass" data-testid="sub-mark" onClick={onMark}>
          <b>{T.mark}</b>
          <small>{T.markNote}</small>
        </button>
        <button type="button" className="sub-ready" onClick={onClose}>
          {T.goOn}
        </button>
      </div>
    </div>
  )
}
