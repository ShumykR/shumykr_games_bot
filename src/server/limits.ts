/** Protection against a script that makes rooms without end. Players on one Wi-Fi share an address, so the limit is wide. */
import type { Env } from './env'

export const TOO_MANY = 'too many rooms'

/** Whether this address may make one more room now. A limiter that fails or is missing stops nobody. */
export async function mayMakeRoom(request: Request, env: Pick<Env, 'NEW_ROOMS'>): Promise<boolean> {
  try {
    return (await env.NEW_ROOMS?.limit({ key: request.headers.get('cf-connecting-ip') ?? 'unknown' }))?.success ?? true
  } catch (error) {
    console.error('room limiter failed', error)
    return true
  }
}
