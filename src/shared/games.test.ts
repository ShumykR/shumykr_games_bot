import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { GAMES } from './games'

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
    expect(`Ігри з друзями: ${GAMES.map((g) => g.name).join(', ')}.`.length).toBeLessThanOrEqual(120)
    expect(`Ігри з друзями: покличте їх і грайте.\n\n${GAMES.map((g) => `${g.emoji} ${g.name} — ${g.about.uk}`).join('\n')}`.length).toBeLessThanOrEqual(512)
  })
})
