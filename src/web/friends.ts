/** Friends exist only in Telegram: the server knows from the launch data who is asking. */
import { useEffect, useState } from 'react'
import type { Friend, Invited } from '../shared/protocol'
import { initData } from './telegram'

let known: Friend[] = []

async function ask<T>(path: string, body: object): Promise<T> {
  const response = await fetch(path, { method: 'POST', body: JSON.stringify({ tg: initData(), ...body }) })
  if (!response.ok) throw new Error(`${path}: ${response.status}`)
  return (await response.json()) as T
}

/** Calls a friend into the room `code`, or into a new one. */
export const inviteFriend = (friend: string, code?: string) => ask<Invited>('/api/invite', { friend, code })

/** Calls a friend into a room of the broken phone. */
export const invitePhone = (friend: string, code: string) => ask<Invited>('/api/phone/invite', { friend, code })

/** Calls a friend into a room of the submarines. */
export const inviteSub = (friend: string, code: string) => ask<Invited>('/api/sub/invite', { friend, code })

/** Calls a friend into a room of the bear. */
export const inviteBear = (friend: string, code: string) => ask<Invited>('/api/bear/invite', { friend, code })

/** Calls a friend into a room of the crowd. */
export const inviteCrowd = (friend: string, code: string) => ask<Invited>('/api/crowd/invite', { friend, code })

/** Calls a friend into a room of the kitchen. */
export const inviteKitchen = (friend: string, code: string) => ask<Invited>('/api/kitchen/invite', { friend, code })
/** Calls a friend into a room of the railway. */
export const inviteRail = (friend: string, code: string) => ask<Invited>('/api/rail/invite', { friend, code })

/** The bot has just been allowed to write to this player. */
export const allowWriting = () => ask('/api/friends', { canWrite: true }).catch(() => {})

/** Latest first; empty outside Telegram. Shows at once what was known before. */
export function useFriends(): Friend[] {
  const [friends, setFriends] = useState(known)
  useEffect(() => {
    if (!initData()) return
    let gone = false
    ask<{ friends: Friend[] }>('/api/friends', {})
      .then((answer) => {
        known = answer.friends
        if (!gone) setFriends(known)
      })
      .catch(() => {}) // Without them the link still works.
    return () => {
      gone = true
    }
  }, [])
  return friends
}
