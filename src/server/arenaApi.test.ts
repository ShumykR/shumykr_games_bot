import { afterEach, describe, expect, it, vi } from 'vitest'
import { arenaApi } from './arenaApi'
import type { Env } from './env'

const api = arenaApi({ HBA_API_KEY: 'key', HBA_URL: 'https://arena' } as Env)
const answerWith = (make: () => Response | Promise<Response>) => {
  const mock = vi.fn(async (_url: string, _init: any) => make())
  vi.stubGlobal('fetch', mock)
  return mock
}

afterEach(() => vi.unstubAllGlobals())

describe('the API of Head Bash', () => {
  it('makes a lobby for an hour, once per key', async () => {
    const mock = answerWith(() => Response.json({ code: 'K7Q2M' }, { status: 201 }))
    expect(await api.createLobby('abc')).toBe('K7Q2M')
    const [url, init] = mock.mock.calls[0]
    expect([url, init.method, JSON.parse(init.body)]).toEqual(['https://arena/api/v1/lobbies', 'POST', { ttlSec: 3600 }])
    expect(init.headers).toMatchObject({ authorization: 'Bearer key', 'idempotency-key': 'abc' })
  })

  it('reads events after the cursor and cancels', async () => {
    const mock = answerWith(() => Response.json({ events: [], cursor: '41' }))
    expect(await api.events('41')).toEqual({ events: [], cursor: '41' })
    await api.cancelLobby('K7Q2M')
    expect(mock.mock.calls.map(([url]) => url)).toEqual(['https://arena/api/v1/events?after=41&limit=100', 'https://arena/api/v1/lobbies/K7Q2M/cancel'])
  })

  it('gives null, never an error, when something is wrong', async () => {
    const wrong = [() => new Response('{}', { status: 401 }), () => new Response('{}', { status: 503 }), () => Promise.reject(new Error('down')), () => new Response('<html>'), () => Response.json({ code: '../x', events: 5 })]
    for (const make of wrong) {
      answerWith(make)
      expect(await api.createLobby('abc')).toBeNull()
      expect(await api.events('0')).toBeNull()
    }
  })

  it('asks nothing without a key', async () => {
    const mock = answerWith(() => Response.json({ code: 'K7Q2M' }))
    expect(await arenaApi({} as Env).createLobby('abc')).toBeNull()
    expect(mock).not.toHaveBeenCalled()
  })
})
