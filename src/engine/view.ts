import { other } from './rules'
import type { GameEvent, GameState, GameView, PlayerId } from './types'

export function viewFor(s: GameState, player: PlayerId): GameView {
  const { hands, drawChoice, ...shared } = structuredClone(s)
  return {
    ...shared,
    you: player,
    hand: hands[player],
    opponentCards: hands[other(player)].length,
    drawChoice: s.current === player ? drawChoice : null,
  }
}

export function eventsFor(events: GameEvent[], player: PlayerId): GameEvent[] {
  return events.map((e) => (e.t === 'draw' && e.player !== player ? { ...e, card: null } : e))
}
