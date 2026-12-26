/** What the lobby says about calling friends: the latest call, and apart from it who cannot come. */
import { T } from './text'

export interface Called {
  nick: string
  sent: boolean // the bot has written to them
}

export function inviteNews(failed: boolean, called: Called | null, declined: string[] = []): string[] {
  const lines: string[] = []
  if (failed) lines.push(T.callFailed)
  else if (called && !declined.includes(called.nick)) lines.push((called.sent ? T.callSent : T.callUnsent)(called.nick))
  if (declined.length) lines.push(T.callDeclined(declined))
  return lines
}
