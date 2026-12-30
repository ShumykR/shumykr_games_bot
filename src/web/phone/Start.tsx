/** /phone, and the question before joining somebody's room. */
import { useState } from 'react'
import { Avatar } from '../avatars'
import { myProfile } from '../profile'
import { navigate } from '../router'
import { Screen } from '../screens/Screen'
import { read, rememberRoom } from '../storage'
import { toGames } from './common'
import { T } from './text'

function You() {
  const [profile] = useState(myProfile)
  return (
    <div className="card you-row">
      <Avatar index={profile.avatar} photo={profile.photo} size={44} />
      <div>
        <small>{T.youPlayAs}</small>
        <strong>{profile.nick}</strong>
      </div>
      <button type="button" className="copy" onClick={() => navigate('/profile', { state: { inApp: true } })}>
        {T.change}
      </button>
    </div>
  )
}

/** A room counts as joined once the player has said so; its own mark keeps it apart from rooms of Conquest. */
export const seatMark = (code: string) => `p_${code}`

export async function newRoom(): Promise<string> {
  const response = await fetch('/api/phone/rooms', { method: 'POST' })
  if (!response.ok) throw new Error(`rooms: ${response.status}`)
  const { code } = (await response.json()) as { code: string }
  rememberRoom(seatMark(code))
  return code
}

export function Start() {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const last = read('phone.room')
  const create = async () => {
    setBusy(true)
    setFailed(false)
    try {
      navigate(`/phone/r/${await newRoom()}`)
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }
  return (
    <Screen
      title={T.title}
      testid="phone-start"
      onBack={toGames}
      footer={
        <>
          {last && (
            <button type="button" className="secondary" onClick={() => navigate(`/phone/r/${last}`)}>
              {T.back} {last}
            </button>
          )}
          <button type="button" className="primary big" disabled={busy} onClick={create}>
            {T.create}
          </button>
        </>
      }
    >
      <div className="big-avatar">
        <img src="/icons/phone.svg" alt="" width="112" height="112" />
      </div>
      <p className="lead">{T.about}</p>
      {failed && (
        <p className="call-news" role="status">
          {T.createFailed}
        </p>
      )}
      <You />
    </Screen>
  )
}

export function Invited({ onJoin }: { onJoin: () => void }) {
  return (
    <Screen
      title={T.title}
      testid="phone-invited"
      onBack={toGames}
      footer={
        <button type="button" className="primary big" onClick={onJoin}>
          {T.join}
        </button>
      }
    >
      <h2 className="invite-title">{T.invited}</h2>
      <p className="lead">{T.about}</p>
      <You />
    </Screen>
  )
}
