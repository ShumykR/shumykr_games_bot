/** A match against the computer, entirely on the device. ?seed=N replays the same match. */
import { useEffect, useState } from 'react'
import type { MapId } from '../../engine/types'
import { t } from '../i18n'
import { MatchScreen } from '../match/MatchScreen'
import { myProfile } from '../profile'
import { LocalSession } from '../session/local'
import { randomPolicy } from '../session/randomPolicy'
import { goHome } from './Screen'

export function Bot({ map, seed }: { map: MapId; seed: number | null }) {
  const [session] = useState(
    () => new LocalSession(map, myProfile(), randomPolicy, { ...(seed === null ? {} : { seed }), opponent: { nick: t('bot'), avatar: 2 } }),
  )
  useEffect(() => () => session.leave(), [session])
  return <MatchScreen session={session} mode="bot" onExit={goHome} />
}
