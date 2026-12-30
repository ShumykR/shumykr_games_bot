/** The players the bot knows: names, friends, blocks. Shared by the games. Telegram ids stay inside; everyone else sees a random `ref`. */
import type { MapId, Rng } from '../engine'
import type { Friend, Profile } from '../shared/protocol'

export interface Store {
  get<T>(key: string): T | undefined
  put(key: string, value: unknown): void
  delete(key: string): void
  list<T>(prefix: string): [string, T][]
}

export interface Player {
  ref: string
  nick: string
  avatar: number
  photo?: string
  canWrite: boolean
  friends: { id: number; at: number; mapId?: MapId }[] // latest first; the map is of the last match of Conquest
  blocked: number[]
}

export const NAMELESS = 'Гравець'
const FRIENDS_KEPT = 30
const REF_ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789'
const REF_LENGTH = 12

export class People {
  constructor(
    private readonly store: Store,
    private readonly rng: Rng,
  ) {}

  find = (id: number) => this.store.get<Player>(`player:${id}`)
  save = (id: number, player: Player) => this.store.put(`player:${id}`, player)

  player(id: number): Player {
    const known = this.find(id)
    if (known) return known
    const ref = Array.from({ length: REF_LENGTH }, () => REF_ALPHABET[Math.floor(this.rng() * REF_ALPHABET.length)]).join('')
    const player: Player = { ref, nick: NAMELESS, avatar: 0, canWrite: false, friends: [], blocked: [] }
    this.store.put(`ref:${ref}`, id)
    this.save(id, player)
    return player
  }

  /** `canWrite`: whether the player lets the bot write to them, if that is known. */
  seen(id: number, canWrite?: boolean): void {
    const player = this.player(id)
    if (canWrite === undefined || player.canWrite === canWrite) return
    this.save(id, { ...player, canWrite })
  }

  /** How the player looks now. */
  rename(id: number, { nick, avatar, photo }: Profile): void {
    const player = this.player(id)
    if (player.nick !== nick || player.avatar !== avatar || player.photo !== photo) this.save(id, { ...player, nick, avatar, photo })
  }

  friends(id: number): Friend[] {
    return (this.find(id)?.friends ?? []).map((f) => {
      const { ref, nick, avatar, photo, canWrite } = this.player(f.id)
      return { ref, nick, avatar, ...(photo ? { photo } : {}), reachable: canWrite }
    })
  }

  friendBy(id: number, ref: string) {
    const friend = this.store.get<number>(`ref:${ref}`)
    return friend === undefined ? undefined : this.find(id)?.friends.find((f) => f.id === friend)
  }

  /** The two have finished a match. Without `mapId` the known map stays. */
  befriend(a: number, b: number, at: number, mapId?: MapId): void {
    for (const [id, friend] of [[a, b], [b, a]]) {
      const player = this.player(id)
      const before = player.friends.find((f) => f.id === friend)
      const rest = player.friends.filter((f) => f.id !== friend)
      this.save(id, { ...player, friends: [{ id: friend, at, mapId: mapId ?? before?.mapId }, ...rest].slice(0, FRIENDS_KEPT) })
    }
  }
}
