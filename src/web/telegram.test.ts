import { describe, expect, it } from 'vitest'
import { nickFrom } from '../shared/nick'
import { launchPath, telegramInvite } from './telegram'

describe('Telegram', () => {
  it('makes a nick the server accepts from any name', () => {
    expect(nickFrom({ first_name: ' Оля ' })).toBe('Оля')
    expect(nickFrom({ first_name: 'Олександра-Вікторія' })).toBe('Олександра-Вікто')
    expect(nickFrom({ first_name: '123456789012345🎲' })).toBe('123456789012345')
    expect(nickFrom({ first_name: ' ', username: 'olya' })).toBe('olya')
    expect(nickFrom({})).toBeNull()
    expect(nickFrom(undefined)).toBeNull()
  })

  it('invites into the game, or through the chat while the Main Mini App is off', () => {
    expect(telegramInvite('ABC234', { username: 'x_bot', mainApp: true })).toBe('https://t.me/x_bot?startapp=ABC234')
    expect(telegramInvite('ABC234', { username: 'x_bot', mainApp: false })).toBe('https://t.me/x_bot?start=ABC234')
    expect(telegramInvite('ABC234', null)).toBeNull()
    expect(telegramInvite('ABC234', { username: 'x_bot', mainApp: true }, 'p_')).toBe('https://t.me/x_bot?startapp=p_ABC234')
  })

  it('opens the room the player was called to, and the list of games otherwise', () => {
    expect(launchPath('abc234', '/')).toBe('/r/ABC234')
    expect(launchPath('p_ab12cd', '/')).toBe('/phone/r/AB12CD')
    expect(launchPath('b_ab12cd', '/')).toBe('/bear/r/AB12CD')
    expect(launchPath('c_ab12cd', '/')).toBe('/crowd/r/AB12CD')
    expect(launchPath('k_ab12cd', '/')).toBe('/rail/r/AB12CD')
    expect(launchPath('z_ab12cd', '/')).toBe('/kitchen/r/AB12CD')
    expect(launchPath(undefined, '/')).toBe('/games')
    expect(launchPath('p_../evil', '/')).toBe('/games')
    expect(launchPath(undefined, '/r/ABC234')).toBeNull()
  })
})
