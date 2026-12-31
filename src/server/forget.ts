/** Forgets once, at the first start after the deployment, all friends and the rooms the hub has heard of: the owner asked for a clean start. */
import { NAMELESS, type Player, type Store } from './People'
import { PARTY_GAMES } from './PartyInvites'

const MARK = 'forgotten'

export function forgetOnce(store: Store): void {
  if (store.get(MARK)) return
  // Who blocked whom and who lets the bot write are the players' own decisions and stay; `ref` keeps the buttons to unblock working.
  for (const [key, { ref, canWrite, blocked }] of store.list<Player>('player:')) store.put(key, { ref, nick: NAMELESS, avatar: 0, canWrite, friends: [], blocked } satisfies Player)
  // `arena:` stays: its cursor says which events of Head Bash have been read, and its lobbies end by themselves.
  const keys = Object.values(PARTY_GAMES).flatMap(({ keys }) => Object.values(keys))
  for (const prefix of ['invite:', 'pair:', 'room:', ...keys]) for (const [key] of store.list(prefix)) store.delete(key)
  store.put(MARK, 1)
}
