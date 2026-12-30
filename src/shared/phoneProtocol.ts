/** The wire contract of the broken phone. */
import type { Entry, Task, Value } from '../phone/types'
import type { OwnProfile, Profile } from './protocol'

export const MAX_PHONE_MESSAGE_BYTES = 140 * 1024

export type PhoneClientMsg =
  | { t: 'hello'; token: string; profile: OwnProfile; tg?: string }
  | { t: 'start' } | { t: 'leave' } | { t: 'again' }
  | { t: 'next'; chain: number; count: number } // after the page the player sees, so that two taps turn one
  | { t: 'put'; step: number; value: Value; ready: boolean } // a draft, «done», or taking it back

export interface PhonePlayer extends Profile { online: boolean; ready: boolean }

export interface PhoneSnapshot {
  code: string; phase: 'lobby' | 'play' | 'reveal'
  you: number; host: number // indices into players
  players: PhonePlayer[]
  task: (Task & { steps: number; draft: Value | null }) | null // while playing
  reveal: { chain: number; chains: number; count: number; length: number; takeoverIn: number } | null // takeoverIn: ms until others than the host may turn
  deadline: number | null; now: number // server ms
  declined?: string[] // nicks of invited friends who cannot play now
}

export type PhoneErrorCode = 'full' | 'started' | 'not_found' | 'bad_message' | 'replaced' | 'alone'

export type PhoneServerMsg =
  | { t: 'room'; room: PhoneSnapshot }
  | { t: 'entry'; chain: number; index: number; entry: Entry } // one revealed step per message
  | { t: 'error'; code: PhoneErrorCode }
