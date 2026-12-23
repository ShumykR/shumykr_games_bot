import { useEffect, useState } from 'react'
import { t } from './i18n'
import { MatchScreen } from './match/MatchScreen'
import { LocalSession } from './session/local'
import { randomPolicy } from './session/randomPolicy'

/** ?seed=N replays the same match. */
function createSession() {
  const seed = new URLSearchParams(location.search).get('seed')
  return new LocalSession('ukraine', { nick: t('you'), avatar: 0 }, randomPolicy, {
    ...(seed === null ? {} : { seed: Number(seed) }),
    opponent: { nick: t('bot'), avatar: 2 },
  })
}

export function App() {
  const [session] = useState(createSession)
  useEffect(() => () => session.leave(), [session])
  return <MatchScreen session={session} />
}
