/**
 * Follows the session. `update` is the newest state, which moves are made against;
 * `frame` is what the map and the HUD show, a little behind while things move.
 */
import { useEffect, useState } from 'react'
import type { GameEvent, GameView } from '../../engine/types'
import type { MatchSession, SessionUpdate } from '../session/types'
import { Playback, type Frame } from './playback'

export interface Snapshot {
  update: SessionUpdate
  lastEvent: GameEvent | null
  emote: SessionUpdate['emote'] | null
  /** Counts rematches, so that nothing on screen carries over into the next match. */
  match: number
}

const EMOTE_MS = 2200

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export function useSession(session: MatchSession) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [frame, setFrame] = useState<Frame | null>(null)
  const [playback] = useState(() => new Playback(setFrame, reducedMotion))

  useEffect(() => {
    let previous: GameView | null = null
    let version: number | null = null
    const unsubscribe = session.subscribe((update) => {
      const view = update.room.view
      const restarted = previous?.phase === 'over' && view?.phase !== 'over'
      if (view && update.room.version !== version) {
        version = update.room.version
        previous = view
        playback.push(view, update.events)
        // A tab in the background, or a new match, goes straight to the current state.
        if (document.hidden || restarted) playback.flush()
      }
      const action = [...update.events].reverse().find((e) => e.t === 'attack' || e.t === 'maneuver' || e.t === 'reinforce' || e.t === 'card')
      setSnapshot((old) => {
        const kept = restarted ? null : old
        return {
          update,
          lastEvent: action ?? kept?.lastEvent ?? null,
          match: (old?.match ?? 0) + (restarted ? 1 : 0),
          emote: update.emote ?? kept?.emote ?? null,
        }
      })
    })
    const flush = () => playback.flush()
    document.addEventListener('visibilitychange', flush)
    return () => {
      unsubscribe()
      document.removeEventListener('visibilitychange', flush)
      playback.stop()
    }
  }, [session])

  const emoteId = snapshot?.emote?.id
  useEffect(() => {
    if (emoteId === undefined) return
    const id = setTimeout(() => setSnapshot((old) => old && { ...old, emote: null }), EMOTE_MS)
    return () => clearTimeout(id)
  }, [emoteId])

  return { snapshot, frame, skip: () => playback.skip() }
}
