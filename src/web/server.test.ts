import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => vi.unstubAllGlobals())
/** A fresh copy each time, and what it says now. */
async function fresh(answer: () => Promise<Response>) {
  vi.resetModules()
  vi.stubGlobal('fetch', vi.fn(answer))
  const server = await import('./server')
  return { ...server, asked: fetch as unknown as ReturnType<typeof vi.fn> }
}

it('tells a spent limit from a lost network', async () => {
  const busy = await fresh(async () => new Response('busy', { status: 503 }))
  await busy.unreachable()
  expect(busy.trouble()).toBe('busy')
  await busy.unreachable()
  expect(busy.asked, 'asks seldom').toHaveBeenCalledTimes(1)
  busy.reached()
  expect(busy.trouble()).toBe(null)
  const lost = await fresh(() => Promise.reject(new TypeError('network')))
  await lost.unreachable()
  expect(lost.trouble()).toBe(null)
})

it('says why a room was not made', async () => {
  const many = await fresh(async () => new Response('too many rooms', { status: 429 }))
  await expect(many.makeRoom('/api/rooms')).rejects.toThrow()
  expect(many.trouble()).toBe('tooMany')
  const spent = await fresh(async () => new Response('error code: 1027', { status: 429 }))
  await expect(spent.makeRoom('/api/rooms')).rejects.toThrow()
  expect(spent.trouble()).toBe('busy')
  const fine = await fresh(async () => Response.json({ code: 'ABC234' }))
  expect(await fine.makeRoom('/api/rooms')).toBe('ABC234')
  expect(fine.trouble()).toBe(null)
})
