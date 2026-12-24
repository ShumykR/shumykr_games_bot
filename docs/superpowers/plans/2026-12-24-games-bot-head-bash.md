# Games Bot, Part 2: Head Bash. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** @shumykr_games_bot calls friends to Head Bash with one tap, as it already does for Conquest, with one list of friends for both games.

**Architecture:** The hub creates lobbies through the Bot API of Head Bash and reads its events from the hub's alarm while lobbies are open.
`ArenaCore` holds the logic, pure like `HubCore`; what both need (players, friends, blocks) moves to `People`. In Head Bash only the
bot's settings and one request for permission to write change.

**Tech Stack:** TypeScript, Cloudflare Workers and Durable Objects, vitest, Playwright; Head Bash: Vite, wrangler.

**Spec:** [games bot design](../specs/2026-12-23-games-bot-design.md). API contract: `docs/integration/openapi.yaml` in `ShumykR/head-bash`.

## Global Constraints

- Everything in "Do not break" of `AGENTS.md`. Telegram ids never reach another player: buttons carry a `ref` or a lobby code only.
- A failure of Head Bash never touches Conquest. No key or no answer: the bot says "Head Bash зараз недоступний".
- `POST /lobbies` with `ttlSec: 3600`; `GET /events` every 4 s, only while lobbies are open; 30 s after a failure. Production API only.
- `HBA_API_KEY` is a Worker secret: never logged. `HBA_URL` is an optional variable, for tests.
- Existing data of the hub stays readable. No new Durable Object class, so no new migration.
- Pushing `main` in either repository publishes to players: only when the owner agrees.

## Decisions the design left open

- `/start`: row 1 `🗺️ Conquest`, `🚗 Head Bash` (both `web_app`); a row per friend, `Олег 🗺️` (`web_app`, `/play/REF`) and `Олег 🚗`
  (callback `hb:REF`); last row `➕ Новий друг 🗺️` (`web_app`) and `➕ Новий друг 🚗` (callback `hbnew`).
- Buttons open `https://shumykr.github.io/head-bash/?room=CODE`: the game already reads `room` inside Telegram.
- The link for a new friend is built here, `https://t.me/<bot username>/arena?startapp=l_CODE`, not taken from `miniAppUrl`.
- Lobby codes of the two games may coincide, so everything of Head Bash is stored under `arena:` and has its own callbacks:
  `hn:CODE` (not now), `hx:CODE` (cancel).
- A permission given inside Head Bash reaches the hub by itself: Telegram sends the bot a message with `write_access_allowed`.
- Friends without a known Conquest map get a random one, so `mapId` of a friend becomes optional.
- The Worker reaches another Worker of the account by `fetch` with the flag `global_fetch_strictly_public`. If production refuses that,
  use a service binding to `head-bash`.
- Only lobbies made by the bot count. Rooms made inside Head Bash itself are not reported by its API, so they do not make friends.

## Review Focus

- Double tap on `Олег 🚗`: one lobby, one message (Task 2).
- The same events read twice, or events of unknown lobbies and types: nothing is written twice, nothing fails (Task 1).
- The friend enters before Telegram has answered with the message id: the message still ends in the right state (Task 1).
- A match that did not count (`desync`, `aborted`), or one account in both seats: no winner announced, no friendship (Task 1).
- Head Bash is down while an invitation is open: polling slows down, Conquest invitations still work and expire (Task 2).

### Task 1: the logic of Head Bash invitations

**Files:**
- Create: `src/server/People.ts`, `src/server/ArenaCore.ts`, `src/server/ArenaCore.test.ts`
- Modify: `src/server/HubCore.ts` (uses `People`; behaviour unchanged), `src/server/HubCore.test.ts` (one case: friend without a map)

**Interfaces, produced:**
- `class People(store: Store, rng: Rng)`: `find(id)`, `player(id)`, `save(id, player)`, `seen(id, canWrite?)`, `friends(id): Friend[]`,
  `friendBy(id, ref): { id: number; mapId?: MapId } | undefined`, `befriend(a, b, now, mapId?)` (both sides; keeps the known map)
- `HubCore.withdraw(from, to): Call[]` closes an open Conquest invitation of the pair
- `interface ArenaEvent { id: number; type: string; code: string; data: any }`
- `class ArenaCore(store, people)`:
  - `pending(from, to: number | null, now): string | null` — the open lobby of the same pair under 60 s old
  - `invite(from, to: number | null, code, bot: string, now): { calls: Call[]; sent: boolean }` — `calls` are for the friend (if the bot may
    write) and for the inviter. Each `sendMessage` is followed by `delivered(code, 'from' | 'to', messageId | null, refused?): Call[]`
  - `withdraw(from, to): { calls: Call[]; cancel: string[] }` — `cancel`: codes to cancel through the API
  - `decline(id, code): Call[] | null`; `cancel(id, code): Call[] | null` (inviter only)
  - `cursor(): string`; `events(events: ArenaEvent[], cursor: string, now): Call[]`
  - `isOpen(): boolean`; `expire(now): Call[]`; `nextExpiry(): number | null`

- [ ] **Step 1:** Move the shared part into `People`. `npx vitest run src/server/HubCore.test.ts` passes unchanged. Commit.
- [ ] **Step 2: failing tests** in `ArenaCore.test.ts`, with the store and players of `HubCore.test.ts`:
  - friend: text `🚗 Анна кличе в Head Bash`, buttons `🎮 Грати` (`…/head-bash/?room=K7Q2M`) and `Не зараз` (`hn:K7Q2M`); inviter: `🎮 Грати` and
    `Скасувати` (`hx:K7Q2M`); no Telegram id in any text or button
  - friend unreachable, or `to` is null: only the inviter is written to, with a `url` button `📨 Надіслати` to `https://t.me/share/url` whose
    `url` is `https://t.me/shumykr_games_bot/arena?startapp=l_K7Q2M`; blocked friend: no message, inviter sees the usual text
  - `match.started`: both messages edited to `🔥 Head Bash: матч триває`; `match.finished` with `score` or `forfeit`: `🏆 Head Bash: перемога — Богдан`
    and the score; they become friends; a rematch edits again
  - `desync`, `aborted`: `Head Bash: матч не зараховано`, no friendship; the same `tgUserId` in both seats or a missing one: no friendship
  - the friend joins while the inviter is not in the lobby: the inviter is told once; not told if present
  - `decline` by the friend only: the friend's message offers `bl:REF`, the inviter gets `Богдан: зараз не можу грати`; `cancel` by the inviter only
  - `lobby.closed`: an open invitation becomes `вже неактуальне` without buttons; a finished one keeps its result; `isOpen()` turns false
  - events with `id` not above the cursor are skipped; unknown code and type are ignored; the cursor is kept
  - `delivered` after `match.started` returns the edit that was missed; `refused` marks the friend as not reachable
  - an hour without a match, or 3 hours without events: closed, forgotten a day later
- [ ] **Step 3:** Run them, see them fail; implement; `npx vitest run src/server` passes. Commit.

### Task 2: the client, the hub object and the bot

**Files:**
- Create: `src/server/arenaApi.ts`, `src/server/arenaApi.test.ts`
- Modify: `HubDO.ts`, `bot.ts`, `bot.test.ts`, `env.ts`, `wrangler.jsonc`, `scripts/telegram-setup.ts`, `.github/workflows/ci.yml`, `e2e/online.mjs`

**Interfaces, produced:**
- `arenaApi(env)`: `createLobby(key: string): Promise<string | null>` (the code), `cancelLobby(code): Promise<void>`,
  `events(after: string): Promise<{ events: ArenaEvent[]; cursor: string } | null>`; never throws, 5 s timeout, null without a key
- `HubDO.arenaInvite(from: number, ref: string | null, bot: string): Promise<'ok' | 'unavailable' | 'unknown'>`, `arenaDecline(id, code): Promise<boolean>`,
  `arenaCancel(id, code): Promise<boolean>`

- [ ] **Step 1: failing tests.** `arenaApi`: address, `Authorization: Bearer`, `Idempotency-Key`, `{ ttlSec: 3600 }`; null on 401, 503, a network error, a
  malformed answer. `bot`: the keyboard above; `hb:REF`, `hbnew`, `hn:`, `hx:` reach the hub; `unavailable` answers the tap with
  `Head Bash зараз недоступний`; `write_access_allowed` calls `setCanWrite(id, true)` and sends nothing.
- [ ] **Step 2:** Implement. `arenaInvite` joins simultaneous taps as `invite` does and withdraws the pair's Conquest invitation; `invite` withdraws
  the pair's Head Bash one. The alarm serves both: it polls when due, reads on while a page is full (100 events), and `rearm` takes the earliest time.
- [ ] **Step 3:** `ci.yml` passes `HBA_API_KEY` in the secrets file if it is set, with or without the token of the bot. The descriptions in
  `telegram-setup.ts` name both games. `npm run typecheck && npx vitest run src/server` passes. Commit.
- [ ] **Step 4: e2e** with a fake Head Bash (`--var HBA_URL:…`): `hbnew` → two players finish → each sees the other in `/start` → `hb:REF` twice at once →
  one lobby, one message → `hn:` → again → started → finished → both messages show the result → no more polling after `lobby.closed`. With the fake
  API down: the tap is answered with the refusal, and a Conquest invitation still works. `npm run e2e` passes. Commit.

### Task 3: Head Bash

Repository `ShumykR/head-bash`, branch `claude/serene-ride-jzj38s`.

**Files:** modify `server/wrangler.toml`, `src/platform/telegram.ts`, `src/main.ts`, `scripts/telegram-e2e.mjs`, and documents that name @DriveHQ_Bot.

**Interfaces, produced:** `TelegramPlatform.askToWrite(): void` — once per device (`localStorage`), not if `user.allows_write_to_pm`, needs version 6.9.

- [ ] **Step 1: failing e2e:** the stub records `requestWriteAccess`: called once after entering a lobby from a launch, not again after a reload,
  and not when the game is opened without a lobby.
- [ ] **Step 2:** Implement: call it when the server has seated the player in the room of the launch (`start_param` or `?room=`).
- [ ] **Step 3:** In both environments `TG_BOT_USERNAME = "shumykr_games_bot"`, `TG_APP_SHORT_NAME = "arena"`, `TG_BOT_ID` = the number **from the owner**.
- [ ] **Step 4:** `npm test && npm run build`, `npx tsc --noEmit` in `server`, `server/scripts/bot-smoke.mjs`, `scripts/telegram-e2e.mjs`, `scripts/online-ui.mjs`
  pass. Commit, push the branch.

### Task 4: documents and release

- [ ] `AGENTS.md`, `README.md` (the secret `HBA_API_KEY`, the `arena` app), the state of the design. `npm run typecheck && npm test && npm run e2e`. Push the branch.
- [ ] The owner: `/newapp` → `arena`; the bot's numeric id; one new key as `BOT_API_KEY` in `head-bash` and `HBA_API_KEY` in this repository.
- [ ] With the owner's agreement publish Head Bash first (it must know the bot and the key), then this repository.
- [ ] The owner checks with a friend on two phones: new friend by link, one-tap call, "Не зараз", the result in the chat. This also shows whether the
  Worker reaches Head Bash (see the flag above).
