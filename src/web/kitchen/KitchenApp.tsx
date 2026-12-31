/** The broken kitchen. Loaded only when the player opens it. */
import '@fontsource/alegreya-sans/cyrillic-400.css'
import '@fontsource/alegreya-sans/cyrillic-700.css'
import '@fontsource/alegreya-sans/latin-400.css'
import '@fontsource/alegreya-sans/latin-700.css'
import '@fontsource/yeseva-one/cyrillic-400.css'
import '@fontsource/yeseva-one/latin-400.css'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Sign } from '../../kitchen/cook'
import type { DishId } from '../../kitchen/food'
import { medals } from '../../kitchen/medals'
import { isThrough, type Result } from '../../kitchen/party'
import { newKitchen, type Done, type Kitchen } from '../../kitchen/stove'
import { seeded } from '../../rail/seed'
import { inviteKitchen } from '../friends'
import { navigate } from '../router'
import { makeRoom } from '../server'
import { lastRoom, rememberRoom } from '../storage'
import { Brief, Card, End, Games, Head, Leave, Lid, Mute, Replay, Rules, Verdict } from './cards'
import './kitchen.css'
import { Connecting, Notice, Room, seatMark } from './Room'
import { LocalKitchen, ME } from './session'
import { sound } from './sound'
import { Stage, type Pictures, type View } from './Stage'
import { T } from './text'

type Phase =
  | { k: 'start' | 'rules' | 'brief' | 'shift' | 'end' }
  | { k: 'leave'; acts: Done[]; seconds: number; kitchen: Kitchen; options: DishId[] }
  | { k: 'lid' | 'verdict' | 'replay'; i: number }

const names = (cook: number) => (cook === ME ? null : T.cooks[cook])

async function newRoom(): Promise<string> {
  const code = await makeRoom('/api/kitchen/rooms')
  rememberRoom(seatMark(code))
  return code
}

/** An evening with two cooks of the computer, and the way to the friends. */
function Alone({ seed, seconds }: { seed?: number; seconds?: number }) {
  const [game, setGame] = useState<LocalKitchen | null>(null)
  const [phase, setPhase] = useState<Phase>({ k: 'start' })
  const [results, setResults] = useState<Result[]>([])
  const [pictures, setPictures] = useState<Pictures>({})
  const [turn, setTurn] = useState(0)
  const [slip, setSlip] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const last = lastRoom('kitchen')

  const create = async () => {
    setBusy(true)
    setFailed(false)
    try {
      navigate(`/kitchen/r/${await newRoom()}`)
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }
  const begin = () => {
    setGame(new LocalKitchen(seed === undefined ? Math.random : seeded(seed), seconds))
    setResults([])
    setPhase({ k: 'brief' })
    sound.door()
  }
  const leave = (g: LocalKitchen, p: Phase & { k: 'leave' }, note: Sign[], guess?: DishId) => {
    g.end(p.acts, p.seconds, note, guess)
    sound.door()
    if (g.n < g.party.shifts) return setPhase({ k: 'brief' })
    setResults(g.results())
    sound.bell()
    setPhase({ k: 'lid', i: 0 })
  }
  const show = useCallback((i: number) => setPhase({ k: 'verdict', i }), [])

  const view = useMemo((): View => {
    switch (phase.k) {
      case 'brief':
        return { k: 'still', kitchen: game!.kitchen() }
      case 'shift':
        return {
          k: 'shift', kitchen: game!.kitchen(), seconds: game!.seconds, ...(game!.order ? { teach: game!.order } : {}),
          onEnd: (acts, seconds, kitchen) => {
            sound.bell()
            setPhase({ k: 'leave', acts, seconds, kitchen, options: game!.n ? game!.options(kitchen) : [] })
          },
        }
      case 'leave':
        return { k: 'still', kitchen: phase.kitchen }
      case 'lid':
      case 'verdict': {
        const r = results[phase.i]
        return { k: 'plate', vessel: r.kitchen[r.pot], open: phase.k === 'verdict' }
      }
      case 'replay':
        return { k: 'replay', result: results[phase.i], onShift: (n) => (setTurn(n), setSlip('')), onSlip: setSlip, onEnd: () => show(phase.i) }
      default:
        return { k: 'still', kitchen: newKitchen() }
    }
  }, [phase, game, results, show])

  const over = () => {
    switch (phase.k) {
      case 'start':
        return (
          <Card title={T.title} testid="kitchen-start">
            <p role="status">{failed ? T.createFailed : T.about}</p>
            <button type="button" data-testid="kitchen-create" disabled={busy} onClick={() => void create()}>
              {T.create}
            </button>
            <button type="button" className="blue" data-testid="kitchen-alone" onClick={begin}>
              {T.alone}
              <small>{T.aloneHint}</small>
            </button>
            {last && (
              <button type="button" className="plain" onClick={() => navigate(`/kitchen/r/${last}`)}>
                {T.back} {last}
              </button>
            )}
            <div className="kit-two">
              <button type="button" className="plain" onClick={() => setPhase({ k: 'rules' })}>
                {T.how}
              </button>
              <Games />
            </div>
          </Card>
        )
      case 'rules':
        return <Rules onClose={() => setPhase({ k: 'start' })} />
      case 'brief': {
        const g = game!
        return <Brief order={g.order} before={T.cooks[g.before]} note={g.note} last={g.last} pictures={pictures} onGo={() => setPhase({ k: 'shift' })} />
      }
      case 'shift':
        return <Head order={game!.order} note={game!.note} pictures={pictures} />
      case 'leave':
        return <Leave key={game!.n} asks={game!.n > 0} last={game!.last} options={phase.options} onDone={(note, guess) => leave(game!, phase, note, guess)} />
      case 'lid': {
        const r = results[phase.i]
        const end = r.shifts[r.shifts.length - 1]
        return (
          <Lid dish={phase.i} of={results.length} by={names(end.cook)} guess={end.guess}>
            <button
              type="button"
              data-testid="kitchen-open"
              onClick={() => {
                sound.lid(r.stars)
                show(phase.i)
              }}
            >
              {T.open}
            </button>
          </Lid>
        )
      }
      case 'verdict': {
        const { i } = phase
        const ends = i === results.length - 1
        return (
          <Verdict result={results[i]}>
            <button type="button" className="blue" data-testid="kitchen-replay" onClick={() => setPhase({ k: 'replay', i })}>
              {T.how2}
            </button>
            <button type="button" data-testid="kitchen-further" onClick={() => setPhase(ends ? { k: 'end' } : { k: 'lid', i: i + 1 })}>
              {ends ? T.finish : T.nextDish}
            </button>
          </Verdict>
        )
      }
      case 'replay': {
        const r = results[phase.i]
        return <Replay order={r.order} shifts={r.shifts} turn={turn} slip={slip} names={names} pictures={pictures} onSkip={() => show(phase.i)} />
      }
      case 'end':
        return (
          <End bill={results.map((r) => ({ order: r.order, stars: r.stars, through: isThrough(r) }))} medals={medals(game!.party.orders, game!.party.done, game!.party.cooks).map((medal, c) => ({ medal, who: <span className="who">{T.cooks[c]}</span> }))}>
            <button type="button" data-testid="kitchen-again" onClick={begin}>
              {T.again}
            </button>
            <button type="button" className="plain" onClick={() => setPhase({ k: 'start' })}>
              {T.close}
            </button>
          </End>
        )
    }
  }
  return (
    <Stage view={view} onPictures={setPictures}>
      {over()}
      {phase.k !== 'shift' && phase.k !== 'replay' && <Mute />}
    </Stage>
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
        const invited = await inviteKitchen(friend, code).catch(() => null)
        if (!gone) navigate(`/kitchen/r/${code}`, { replace: true, state: invited && { invited: { nick: invited.nick, sent: invited.sent } } })
      })
      .catch(() => {
        if (!gone) setFailed(true)
      })
    return () => {
      gone = true
    }
  }, [friend])
  return failed ? <Notice testid="kitchen-call-failed" title={T.title} text={T.createFailed} /> : <Connecting />
}

export default function KitchenApp({ code, friend, seed, seconds }: { code?: string; friend?: string; seed?: number; seconds?: number }) {
  if (code) return <Room key={code} code={code} />
  return friend ? <CallFriend key={friend} friend={friend} /> : <Alone seed={seed} seconds={seconds} />
}
