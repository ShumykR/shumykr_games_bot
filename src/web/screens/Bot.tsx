/** A match against the computer, entirely on the device. ?seed=N replays the same match. */
import { useEffect, useState } from 'react'
import type { CardType, MapId, PlayerId } from '../../engine/types'
import { t } from '../i18n'
import { MatchScreen } from '../match/MatchScreen'
import { myProfile } from '../profile'
import { LocalSession } from '../session/local'
import { randomPolicy } from '../session/randomPolicy'
import { goHome } from './Screen'

export function Bot({ map, seed, first, hand }: { map: MapId; seed: number | null; first?: PlayerId; hand?: CardType[] }) {
  const [session] = useState(
    () => new LocalSession(map, myProfile(), randomPolicy, { ...(seed === null ? {} : { seed }), first, hand, opponent: { nick: t('bot'), avatar: 2 } }),
  )
  useEffect(() => () => session.leave(), [session])
  return <MatchScreen session={session} mode="bot" onExit={goHome} />
}
