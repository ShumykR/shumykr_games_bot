/** A nick made of the player's name in Telegram. */
export const NICK_MAX = 16

export function nickFrom(user: { first_name?: unknown; username?: unknown } | undefined): string | null {
  for (const name of [user?.first_name, user?.username]) {
    let nick = ''
    // By whole characters: half an emoji is not a name.
    for (const char of typeof name === 'string' ? name.trim() : '') if (nick.length + char.length <= NICK_MAX) nick += char
      else break
    if (nick.trim()) return nick.trim()
  }
  return null
}
