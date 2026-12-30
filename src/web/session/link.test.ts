import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Link } from './link'
import type { Platform, SocketLike } from './platform'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

it('suspects the server only after several failures, and forgets it when the server answers', () => {
  let socket!: SocketLike
  const unreachable = vi.fn()
  const reached = vi.fn()
  const connect = () => (socket = { onopen: null, onmessage: null, onclose: null, send() {}, close() {} })
  const platform: Platform = { connect, isOnline: () => true, now: () => Date.now(), listen: () => () => {}, read: () => null, write() {}, unreachable, reached }
  const link = new Link('ws://x', platform, { open() {}, message() {}, lost() {} })
  link.start()
  const fail = () => (socket.onclose!({ code: 1006 }), vi.advanceTimersByTime(5000))
  fail()
  fail()
  expect(unreachable).not.toHaveBeenCalled()
  fail()
  expect(unreachable).toHaveBeenCalledTimes(1)
  link.healthy()
  expect(reached).toHaveBeenCalled()
  fail()
  expect(unreachable).toHaveBeenCalledTimes(1)
  link.stop()
})
