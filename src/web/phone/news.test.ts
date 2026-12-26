import { describe, expect, it } from 'vitest'
import { inviteNews } from './news'
import { T } from './text'

const called = { nick: 'Ігор', sent: false }

describe('news of the invitations', () => {
  it('tells of the latest call even after somebody declined', () => {
    expect(inviteNews(false, called, ['Оля'])).toEqual([T.callUnsent('Ігор'), T.callDeclined(['Оля'])])
  })

  it('does not say a call is waiting once it was declined', () => {
    expect(inviteNews(false, { nick: 'Оля', sent: true }, ['Оля'])).toEqual([T.callDeclined(['Оля'])])
  })

  it('is empty before anyone is called, and says when a call failed', () => {
    expect(inviteNews(false, null, undefined)).toEqual([])
    expect(inviteNews(true, called, undefined)).toEqual([T.callFailed])
  })
})
