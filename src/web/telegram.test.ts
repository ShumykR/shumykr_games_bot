import { describe, expect, it } from 'vitest'
import { nickFrom, telegramInvite } from './telegram'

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
  })
})
