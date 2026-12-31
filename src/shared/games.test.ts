import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ABOUT, GAMES, SHORT_ABOUT } from './games'

describe('the games', () => {
  it('have pictures of their own, so nothing is loaded from other sites', () => {
    for (const { cover } of GAMES) expect(existsSync(`public${cover}`), cover).toBe(true)
  })

  it('have buttons that Telegram accepts and that do not mix up', () => {
    const data = GAMES.filter((g) => g.call.kind === 'button').flatMap((g) => [g.call.friend, g.call.stranger])
    expect(new Set(data).size).toBe(data.length)
    for (const d of data) expect(new TextEncoder().encode(d).length + 12).toBeLessThanOrEqual(64)
  })

  it('fit into what Telegram lets a bot say about itself (scripts/telegram-setup.ts)', () => {
    expect(SHORT_ABOUT.length).toBeLessThanOrEqual(120)
    expect(ABOUT.length).toBeLessThanOrEqual(512)
  })
})
