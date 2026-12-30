import { expect, it } from 'vitest'
import { mayMakeRoom } from './limits'

const from = (ip: string) => new Request('https://game/api/rooms', { method: 'POST', headers: { 'cf-connecting-ip': ip } })

it('stops an address that makes too many rooms, and only that one', async () => {
  const made = new Map<string, number>()
  const NEW_ROOMS = {
    limit: async ({ key }: { key: string }) => {
      made.set(key, (made.get(key) ?? 0) + 1)
      return { success: made.get(key)! <= 2 }
    },
  }
  const asked = []
  for (const ip of ['1.1.1.1', '1.1.1.1', '1.1.1.1', '2.2.2.2']) asked.push(await mayMakeRoom(from(ip), { NEW_ROOMS }))
  expect(asked).toEqual([true, true, false, true])
})

it('lets everyone play when the limiter is missing or broken', async () => {
  expect(await mayMakeRoom(from('1.1.1.1'), {})).toBe(true)
  const broken = { limit: () => Promise.reject(new Error('down')) }
  expect(await mayMakeRoom(from('1.1.1.1'), { NEW_ROOMS: broken })).toBe(true)
})
