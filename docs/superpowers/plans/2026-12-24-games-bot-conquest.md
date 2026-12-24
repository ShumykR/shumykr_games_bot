# Games bot, part 1: Conquest

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** a player invites a known friend with one tap, the bot writes to the friend, and one tap seats them.

**Architecture:** a new Durable Object `HubDO` (one instance) keeps players, friends and invitations. `HubCore` is its
logic: synchronous and pure over a key-value store, it returns Bot API calls for `HubDO` to make. Rooms made to play with
a friend report their whole state to the hub after a change; reports are idempotent.

**Tech stack:** Worker, Durable Object with `ctx.storage.kv`, React, vitest, Playwright e2e.

**Spec:** `docs/superpowers/specs/2026-12-23-games-bot-design.md`. Part 2 (Head Bash) gets its own plan.

## Global constraints

- Telegram ids never reach another player: clients and buttons see a random `ref`.
- New fields in `RoomData` and the protocol are optional. Migration `v2` is added, `v1` untouched.
- A failure of the hub or Telegram never fails or delays a move.
- Only friends can be invited: both finished a match in a friend room. Quick-match rooms never report.
- Outside Telegram nothing changes. Texts in both languages; touch targets 44 px; works at 360×640.

## Review focus

- Double tap or reload while inviting: one message, one room.
- The friend answers before the bot's message id is stored: the message still ends in the right state.
- The bot is blocked: the inviter gets the room and is told to send the link.
- Somebody else's button, an expired one, or a forged `ref`: refused politely, nothing changes.
- The inviter minimised the game: the friend's arrival is announced by the bot.

### Task 1: hub logic

**Files:** create `src/server/HubCore.ts`, `src/server/HubCore.test.ts`; modify `src/shared/protocol.ts` (`Friend`).

**Produces:**
- `interface Store { get<T>(key): T | undefined; put(key, value): void; delete(key): void; list<T>(prefix): [string, T][] }`
- `interface Call { method: string; body: Record<string, unknown> }`
- `interface RoomReport { code; mapId; status: RoomInfo['status']; players: [Who | null, Who | null]; winner: PlayerId | 'draw' | null }`,
  `Who { id: number | null; nick; avatar; online }`
- `Friend { ref: string; nick: string; avatar: number; reachable: boolean }`
- `HubCore`: `seen(id, canWrite?)`, `friends(id)`, `prepare(from, ref, now)`, `invite(from, to, code, mapId, origin, now)`,
  `delivered(code, messageId | null)`, `decline(id, code)`, `block(id, ref, on)`, `report(report, now)`, `alarm(now)`

- [ ] Tests first: friends only after a finished match, not from one account on both seats; `prepare` refuses strangers and
  forged refs, reuses a pending invitation under 60 s old; message text and buttons contain no Telegram id; blocked friend:
  no message, inviter not told; undeliverable: unreachable until seen again; every state edits the message once;
  a reply before `delivered` is caught up; expiry after an hour; cancel when the inviter gives the seat up; offline inviter told.
- [ ] Implement, `npx vitest run src/server/HubCore.test.ts`, commit.

### Task 2: rooms, hub object, API and bot

**Files:** create `src/server/HubDO.ts`; modify `RoomCore.ts`, `RoomDO.ts`, `initData.ts`, `bot.ts`, `index.ts`, `env.ts`,
`src/shared/{protocol,validate}.ts`, `wrangler.jsonc`, `scripts/telegram-setup.ts`, and their tests.

**Produces:**
- `RoomCore.create(code, mapId, now, friendly?)`, `report(): RoomReport | null`, `setDeclined(nick | null, now): Out[]`; snapshot `declined?: string`
- `telegramUser(initData, token, now): Promise<{ id; canWrite } | null>`
- `POST /api/friends {tg, canWrite?}` → `{friends}`; `POST /api/invite {tg, friend, code?}` → `{code, nick, sent}`; 401 without genuine launch data
- webhook: `/start` lists up to five friends; callbacks `no:CODE`, `bl:REF`, `ub:REF`; `my_chat_member`

- [ ] Tests first for the report, validation, `/start` keyboard and `telegramUser`; implement; typecheck; commit.

### Task 3: the app

**Files:** create `src/web/friends.ts`, `src/web/screens/Play.tsx`, `src/web/FriendButtons.tsx`; modify `router.ts`, `App.tsx`, `Home.tsx`,
`Lobby.tsx`, `Room.tsx`, `telegram.ts`, `i18n.ts`, `theme.css`, router test.

- [ ] `/play/REF` invites and replaces itself with `/r/CODE`. Home and the friend lobby show friends. The lobby tells: sent,
  declined, or "send the link"; after an invitation it offers "Скасувати". In Telegram an invitation seats at once.
  Permission to write is asked once, on entering a friend room.

### Task 4: end to end and documents

- [ ] e2e: link → match → resign → friends on both sides → one-tap invitation → bot message → decline → invite again → one-tap entry → result
  edited into the message. Update the old step that expected the "Приєднатися" screen inside Telegram: the spec removes it.
- [ ] `AGENTS.md`, `README.md`; `npm run typecheck && npm test && npm run e2e`; push the branch.
