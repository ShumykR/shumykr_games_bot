import type { Friend } from '../../shared/protocol'
import { Avatar } from '../avatars'
import { t } from '../i18n'

const SHOWN = 5

/** Friends to call with one tap. */
export function FriendRow({ friends, busy = false, title = t('callFriend'), onPick }: { friends: Friend[]; busy?: boolean; title?: string; onPick: (friend: Friend) => void }) {
  if (!friends.length) return null
  return (
    <div className="friends" role="group" aria-label={title} data-testid="friends">
      <span className="friends-title">{title}</span>
      <div className="friends-row">
        {friends.slice(0, SHOWN).map((f) => (
          <button key={f.ref} type="button" className="friend" disabled={busy} onClick={() => onPick(f)}>
            <Avatar index={f.avatar} photo={f.photo} size={30} />
            <span>{f.nick}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
