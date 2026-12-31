import { expect, it } from 'vitest'
import type { KitchenSnapshot } from '../../shared/kitchenProtocol'
import type { Platform, SocketLike } from '../session/platform'
import { OnlineKitchen, type OnlineState } from './online'

it('tells of a finished shift again if it was lost on the way, and counts the time by its own clock', () => {
  let state!: OnlineState
  const sent: { t: string; n?: number }[] = []
  const socket: SocketLike = { onopen: null, onmessage: null, onclose: null, close() {}, send: (data) => void sent.push(JSON.parse(data)) }
  const platform: Platform = { connect: () => socket, isOnline: () => true, now: () => 5000, listen: () => () => {}, read: () => null, write: () => {} }
  const room = (n: number, ready = false): KitchenSnapshot => ({ code: 'ABC234', phase: 'shift', you: 0, host: 0, players: [{ nick: 'Я', avatar: 1, online: true, ready }], apprentice: true, n, shifts: 3, seconds: 35, left: 9000 })
  const hear = (r: KitchenSnapshot) => socket.onmessage!({ data: JSON.stringify({ t: 'room', room: r }) })
  const told = () => sent.filter((m) => m.t === 'acts').map((m) => m.n)
  const phone = new OnlineKitchen('ws://x', { token: 'token-secret', profile: { nick: 'Я', avatar: 1 } }, platform)
  phone.watch((s) => (state = s))
  phone.start()
  socket.onopen!()
  hear(room(0))
  expect(state.until).toBe(14_000)
  phone.acts(0, [])
  hear(room(0))
  expect(told()).toEqual([0]) // still cooking: nothing to repeat
  phone.acts(0, [], 12)
  hear(room(0))
  expect(told()).toEqual([0, 0, 0])
  hear(room(0, true))
  hear(room(1))
  expect(told()).toEqual([0, 0, 0])
  phone.stop()
})
