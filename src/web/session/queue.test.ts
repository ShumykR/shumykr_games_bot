import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QueueSearch } from './queue'
import { FakePlatform } from './testPlatform'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

function start() {
  const platform = new FakePlatform()
  const found: string[] = []
  let replaced = 0
  const search = new QueueSearch('ws://x/api/queue/ws?map=any', 'token-123456', platform, {
    matched: (code) => found.push(code),
    replaced: () => replaced++,
  })
  search.start()
  return { platform, search, found, replaced: () => replaced }
}

describe('QueueSearch', () => {
  it('sends the token and reports the match once', () => {
    const { platform, found } = start()
    platform.socket.open()
    expect(platform.socket.sent).toEqual([{ token: 'token-123456' }])
    platform.socket.receive({ t: 'matched', code: 'ABC234' })
    platform.socket.drop(1000)
    vi.advanceTimersByTime(60_000)
    expect(found).toEqual(['ABC234'])
    expect(platform.sockets.length).toBe(1)
  })

  it('queues again after a dropped connection, but not after being replaced', () => {
    const { platform, replaced } = start()
    platform.socket.drop(1006)
    vi.advanceTimersByTime(500)
    expect(platform.sockets.length).toBe(2)
    platform.socket.drop(4000)
    vi.advanceTimersByTime(60_000)
    expect(platform.sockets.length).toBe(2)
    expect(replaced()).toBe(1)
  })
})
