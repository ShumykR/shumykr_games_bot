# Broken Phone Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A third game of the hub, «Зламаний телефон»: 2–8 players write, draw and guess live, then watch the chains together.

**Architecture:** Pure rules in `src/phone`. A new Durable Object per room (`PhoneRoomCore` pure and tested, `PhoneRoomDO` thin shell), its own WebSocket protocol. The web part is a lazily loaded folder `src/web/phone`; the hub gets a separate invitation logic for rooms with many seats.

**Tech Stack:** TypeScript, React 19, canvas 2D, Cloudflare Workers + Durable Objects, Vitest, Playwright. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-26-broken-phone-design.md`

## Global Constraints

- Read `AGENTS.md` first. No semicolons, single quotes, 2 spaces. Node 22.
- Work on `claude/serene-ride-jzj38s`. Never push to `main`: it publishes to real players.
- 2–8 players. Phrase 45 s, drawing 90 s, guess 45 s.
- The game is Ukrainian only; its texts live in `src/web/phone/text.ts`, not in `i18n.ts`. Only its line in the game list is bilingual.
- Works at 360×640, touch targets ≥ 44 px, insets through `--safe-*`, height through `--screen-height`. Outside Telegram nothing loads from other sites.
- `src/phone` imports nothing from web, server, DOM or Node. Randomness only through `Rng`.
- A player never receives another's phrase or drawing before their task needs it or it is revealed. Telegram ids never leave the server.
- `v1` and `v2` migrations untouched; `RoomData`, existing protocol messages, hub keys and callbacks of Conquest and Head Bash unchanged.
- Every commit message ends with the attribution lines of the session.

## Review Focus

1. The webview reloads or the player switches to a chat mid-drawing: the drawing is still there on return (Tasks 3, 6).
2. A draft or «Готово» for a step that has already ended arrives late: ignored, never written into the next step (Task 1).
3. The same player opens the room twice (two tabs, two devices): one seat, not two players (Task 3).
4. One of two players never comes back: the match still reaches the reveal and the other can turn its pages (Task 3).
5. A very busy drawing reaches the size limit: the editor says so and keeps what is drawn, instead of the server silently refusing it (Task 6).

---

### Task 1: Rules, deck and drawing format

**Files:** Create `src/phone/{types.ts,draw.ts,rules.ts,deck.ts,draw.test.ts,rules.test.ts}`

**Produces:**
```ts
// draw.ts
export const CANVAS = 800
export const COLORS: readonly string[]   // 12 hex colours; 0 is ink, 1 is white
export const WIDTHS = [6, 14, 32] as const
export const MAX_DRAWING_BYTES = 128 * 1024
export const MAX_OPS = 2000
export type Shape = 'line' | 'rect' | 'ellipse' | 'triangle'
export type Op =
  | { t: 'stroke'; c: number; w: number; p: number[] }        // c: colour index, w: width index, p: x,y,x,y…
  | { t: 'erase'; w: number; p: number[] }
  | { t: 'fill'; c: number; x: number; y: number }
  | { t: 'shape'; s: Shape; c: number; w: number; filled: boolean; a: [number, number]; b: [number, number] }
  | { t: 'clear' }                                            // an op, so that undo brings the picture back
export type Drawing = Op[]
export function parseDrawing(v: unknown): Drawing | null     // clean copy; coordinates are integers 0..CANVAS
export function drawingBytes(d: Drawing): number

// types.ts
export const MIN_PLAYERS = 2, MAX_PLAYERS = 8, TEXT_MAX = 100
export type StepKind = 'write' | 'draw' | 'guess'
export type Value = string | Drawing
export interface Entry { by: number | null; kind: StepKind; value: Value; auto?: true }  // by null: the deck
export interface Pending { value: Value; ready: boolean }
export interface Match { players: number; step: number; steps: number; chains: Entry[][]; pending: (Pending | null)[] }
export interface Task { step: number; kind: StepKind; chain: number; prompt: Value | null }

// rules.ts — `phrase()` returns an unused phrase of the deck
export const STEP_MS: Record<StepKind, number>               // write 45_000, draw 90_000, guess 45_000
export function createMatch(players: number, phrase: () => string): Match
export function isOver(m: Match): boolean                    // step === steps
export function taskOf(m: Match, player: number): Task
export function put(m: Match, player: number, step: number, value: Value, ready: boolean): Match  // other step, wrong kind or over: m unchanged
export function allReady(m: Match): boolean
export function closeStep(m: Match, phrase: () => string): Match

// deck.ts
export const DECK: readonly string[]                         // ≥ 200 distinct Ukrainian phrases, 1..TEXT_MAX chars
export function takePhrase(used: number[], rng: Rng): { phrase: string; used: number[] }  // starts over when all are used
```

Chains: with 3+ players, `chains = players`, `steps = max(4, players)`, step 0 is `write`, odd `draw`, even `guess`, and player `i` at step `s` works on chain `(i - s + players * s) % players`. With 2 players, 6 chains each starting with a deck entry `{ by: null, kind: 'write' }`, `steps = 6`: round `r = floor(s / 2)`; at even `s` player `i` draws chain `2r + i`, at odd `s` guesses chain `2r + 1 - i`.
`closeStep` takes each player's pending value whether ready or not; with none (or an empty string or empty drawing) it stores, with `auto`, a deck phrase for `write`, `[]` for `draw`, `'…'` for `guess`.

- [ ] **Step 1: Write the failing tests**

```ts
it('gives everyone a different chain and never their own work twice, for 3..8 players', () => { /* play each match with closeStep; assert per step chains are a permutation; for n >= 4 the first 4 steps of a chain have 4 distinct `by`; steps === Math.max(4, n); kinds are write,draw,guess,draw… */ })
it('lets the third of three draw from the other’s guess on their own chain', () => { /* step 3: taskOf(m, i).chain === i */ })
it('plays two players in three rounds of deck phrases', () => { /* 6 chains × [write(by null), draw, guess]; guesser !== drawer; 6 distinct phrases */ })
it('shows only what the step needs', () => { /* draw task prompt is a string, guess task prompt is a Drawing, write prompt null */ })
it('ignores a late or wrong put', () => { expect(put(m, 0, m.step - 1, 'x', true)).toBe(m) /* also a string on a draw step, and after the end */ })
it('keeps a draft when time is up and fills what is missing', () => { /* ready:false draft is kept without auto; missing → phrase / [] / '…' with auto */ })
it('is ready only when all are, and ready can be taken back', () => {})
it('refuses bad drawings', () => { /* unknown t, colour 12, width 3, coordinate 801 or 1.5, odd-length p, > MAX_OPS, > MAX_DRAWING_BYTES → null; a valid op of each kind round-trips */ })
it('has a deck that does not repeat', () => { /* DECK.length >= 200, all distinct; takePhrase walks the whole deck before repeating */ })
```

- [ ] **Step 2:** `npx vitest run src/phone` — FAIL, modules missing.
- [ ] **Step 3:** Implement the signatures above. All functions return new objects.
- [ ] **Step 4:** `npx vitest run src/phone && npm run typecheck` — PASS.
- [ ] **Step 5:** Commit `feat(phone): rules, deck and drawing format`.

### Task 2: Wire protocol and validation

**Files:** Create `src/shared/{phoneProtocol.ts,phoneValidate.ts,phoneValidate.test.ts}`; Modify `src/shared/validate.ts` (export `parseObject` with an optional byte limit, `profile`, `isToken`).

**Produces:**
```ts
export const MAX_PHONE_MESSAGE_BYTES = 140 * 1024
export type PhoneClientMsg =
  | { t: 'hello'; token: string; profile: Profile; tg?: string }
  | { t: 'start' } | { t: 'leave' } | { t: 'next' } | { t: 'again' }
  | { t: 'put'; step: number; value: Value; ready: boolean }   // a draft, «Готово», or taking it back
export interface PhonePlayer extends Profile { online: boolean; ready: boolean }
export interface PhoneSnapshot {
  code: string; phase: 'lobby' | 'play' | 'reveal'; you: number; host: number
  players: PhonePlayer[]
  task: (Task & { steps: number; draft: Value | null }) | null   // play only
  reveal: { chain: number; chains: number; count: number; length: number } | null
  deadline: number | null; now: number
  declined?: string[]
}
export type PhoneServerMsg =
  | { t: 'room'; room: PhoneSnapshot }
  | { t: 'entry'; chain: number; index: number; entry: Entry }  // one revealed step per message
  | { t: 'error'; code: 'full' | 'started' | 'not_found' | 'bad_message' | 'replaced' | 'alone' }
export function parsePhoneMsg(raw: unknown): PhoneClientMsg | null
```

- [ ] **Step 1: Test** `parsePhoneMsg`: each message round-trips; a text value is trimmed and cut at `TEXT_MAX`; a drawing goes through `parseDrawing`; a negative step, a non-boolean `ready` and a message over the limit give `null`; a 100 KB drawing passes. Existing `validate.test.ts` stays green.
- [ ] **Step 2:** Run, FAIL. **Step 3:** Implement. **Step 4:** `npx vitest run src/shared && npm run typecheck`, PASS. **Step 5:** Commit `feat(phone): wire protocol`.

### Task 3: The room

**Files:** Create `src/server/PhoneRoomCore.ts`, `src/server/PhoneRoomCore.test.ts`

**Consumes:** Tasks 1, 2.

**Produces:**
```ts
export const GRACE_MS = 1500                                  // a draft sent at the last second still counts
export interface PhoneOut { to: number; msg: PhoneServerMsg } // to: seat index
export interface PhoneReport { code: string; status: 'waiting' | 'playing' | 'over'; full: boolean; players: { id: number; nick: string; avatar: number }[] }
export class PhoneRoomCore {
  static create(code: string, now: number): PhoneRoomCore
  static fromJSON(data: PhoneRoomData): PhoneRoomCore
  toJSON(): PhoneRoomData
  join(token: string, profile: Profile, now: number, tgId?: number | null): { seat: number; out: PhoneOut[] } | { seat: null; error: 'full' | 'started'; out: PhoneOut[] }
  handle(seat: number, msg: PhoneClientMsg, now: number, rng: Rng): PhoneOut[]
  disconnect(seat: number, now: number): PhoneOut[]
  setOnline(seat: number, online: boolean): void
  setDeclined(nick: string, now: number): PhoneOut[]
  alarm(now: number, rng: Rng): { out: PhoneOut[]; expired: boolean }
  nextAlarm(): number
  expired(now: number): boolean
  report(): PhoneReport
}
/** Drawings are too big to sit in one stored value: they are kept apart. */
export function detach(data: PhoneRoomData): { data: PhoneRoomData; drawings: Map<string, Drawing> }  // keys `d:<chain>:<step>` and `d:p:<seat>`
export function attach(data: PhoneRoomData, drawings: Map<string, Drawing>): PhoneRoomData
```

Behaviour: seats are an array in order of joining; a known token or `tgId` returns its seat. `host` is the first online seat. `start` (host, lobby, ≥ 2 online, else error `alone`) drops offline seats (their sockets have none, so indices are reassigned before anyone is told: `join` and the shell look the seat up by token) and begins. `leave` works only in the lobby. A step ends when `allReady` or at `deadline + GRACE_MS`. After the last step: `reveal` at chain 0, count 1. `next` (host) shows the next entry, then the next chain with count 1; after the last entry it does nothing. `again` (host, everything shown) returns to the lobby, keeping seats and used phrases. Lobby and reveal expire after 1 h; a match that no one is connected to expires 1 h after its last step ends. In the reveal, joining or rejoining sends every already shown entry of the current chain as `entry` messages.

Because `start` may reassign indices, the shell stores the seat's token in the socket attachment and asks `seatOf(token: string): number | null` (add it to the class).

- [ ] **Step 1: Write the failing tests** (`T0` and `seededRng` as in `RoomCore.test.ts`)

```ts
it('seats eight and refuses the ninth and latecomers', () => {})
it('keeps one seat for the same token or Telegram account', () => {})          // Review Focus 3
it('makes the first online player the host', () => {})
it('starts only for the host with two online, without the absent', () => {})
it('moves on when all are ready, or when the time and grace are over', () => {})
it('gives back the draft after a reconnect', () => { /* put ready:false, disconnect, join → snapshot.task.draft equals it */ })  // Review Focus 1
it('reaches the reveal with one of two gone, and the other turns the pages', () => {})  // Review Focus 4
it('sends a player only their own task and only revealed entries', () => { /* JSON of every PhoneOut to seat 0 never contains another chain's secret before its turn; no tgId anywhere */ })
it('reveals one entry per next and replays them to someone who returns', () => {})
it('goes back to the lobby and does not repeat phrases', () => {})
it('expires unstarted, finished and abandoned rooms after an hour', () => {})
it('splits drawings out of the stored data and puts them back', () => { expect(attach(...detach(d))).toEqual(d) })
```

- [ ] **Step 2:** `npx vitest run src/server/PhoneRoomCore.test.ts` — FAIL. **Step 3:** Implement. **Step 4:** PASS, `npm run typecheck`. **Step 5:** Commit `feat(phone): the room`.

### Task 4: Durable Object and routes

**Files:** Create `src/server/PhoneRoomDO.ts`; Modify `src/server/{index.ts,env.ts,socket.ts}`, `wrangler.jsonc`, `e2e/online.mjs`

**Consumes:** `PhoneRoomCore`, `parsePhoneMsg`.

**Produces:** `POST /api/phone/rooms` → `{ code }`; `GET /api/phone/rooms/:code/ws`; binding `PHONE_ROOMS`; `createPhoneRoom(env: Env): Promise<string>`; `PhoneRoomDO.create(code)`, `.info(): { status, full } | null`, `.setDeclined(nick)`.

Model it on `RoomDO`: output gate, `blockConcurrencyWhile`, `replaced`/`not_found` close codes. Store `room` plus one key per drawing, writing only those that changed. `send` accepts `PhoneServerMsg`. Migration `{ "tag": "v3", "new_sqlite_classes": ["PhoneRoomDO"] }`.

- [ ] **Step 1: Write the failing check** — `phoneServer()` in `e2e/online.mjs`: make a room with `fetch`, connect two Node `WebSocket`s, send `hello`, `start`, then `put … ready:true` for 6 steps (send one drawing of about 100 KB), expect `phase: 'reveal'` and `entry` messages; restart wrangler mid-match and assert the draft and drawings survive; a third socket gets `started`.
- [ ] **Step 2:** `npm run e2e` — FAIL at `phoneServer` (404). **Step 3:** Implement. **Step 4:** `npm run e2e && npm run typecheck` — PASS. **Step 5:** Commit `feat(phone): room server`.

### Task 5: Entering the game: session, routes, lobby, game list

**Files:** Create `src/web/phone/{PhoneApp.tsx,Start.tsx,Lobby.tsx,session.ts,session.test.ts,text.ts,phone.css}`, `public/icons/phone.svg`; Modify `src/web/{router.ts,router.test.ts,App.tsx,telegram.ts,telegram.test.ts}`, `src/shared/{games.ts,games.test.ts}`, `src/server/{bot.ts,bot.test.ts}`

**Produces:**
```ts
// router.ts
| { name: 'phone'; code?: string; friend?: string }            // /phone, /phone/r/CODE, /phone/play/REF
// session.ts — on Link and Platform, like OnlineSession
export interface PhoneState { room: PhoneSnapshot | null; entries: Entry[]; connection: 'connecting' | 'ok' | 'lost'; fatal: 'full' | 'started' | 'not_found' | 'replaced' | null; alone: boolean }
export class PhoneSession {
  constructor(url: string, hello: { token: string; profile: Profile; tg?: string }, platform: Platform)
  watch(fn: (s: PhoneState) => void): void; start(): void; stop(): void
  put(value: Value, ready: boolean): void                      // keeps the latest and sends it again after a reconnect, for the same step only
  send(msg: { t: 'start' | 'next' | 'again' | 'leave' }): void
}
// telegram.ts
telegramInvite(code: string, info?: BotInfo | null, prefix?: string): string | null   // prefix 'p_' for this game
// games.ts
export const PHONE: Game & { home: { path: string } }  // id 'phone', name 'Зламаний телефон', emoji '📞', icon '/icons/phone.svg',
// about { uk: 'Малюйте фрази друзів і вгадуйте, що вийшло', en: 'Draw and guess with friends (in Ukrainian)' },
// home '/phone', call { kind: 'page', friend: '/phone/play/', stranger: '/phone' }
```

`App.tsx` loads `PhoneApp` with `React.lazy`. `Start` shows nick and avatar (`myProfile`) and «Створити кімнату». `Lobby` lists players, has the share block (as `Lobby.tsx`: `shareInTelegram` / `navigator.share` / copy) and «Почати» for the host, disabled below 2; test ids `phone-start`, `phone-lobby`. `startapp=p_CODE` and `/start p_CODE` open `/phone/r/CODE`; in Telegram or for a known room entering needs no extra tap, otherwise one «Приєднатися».

- [ ] **Step 1: Tests:** the three routes parse; `startParam` `p_ab12cd` → `/phone/r/AB12CD` and a bare code still leads to Conquest; `telegramInvite('AB', info, 'p_')` ends with `startapp=p_AB`; `answer` for `/start p_AB12CD` opens `/phone/r/AB12CD`; the bot menu lists three games; session: resends the last `put` after a reconnect for the same step, drops it for a new one, collects `entry` messages per chain, sets `fatal` on `started`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** `npx vitest run src/web src/server/bot.test.ts src/shared && npm run typecheck` — PASS; `npm run build` shows a separate chunk for the game. **Step 5:** Commit `feat(phone): entry, lobby and the game list`.

### Task 6: Drawing editor

**Files:** Create `src/web/phone/{fill.ts,fill.test.ts,render.ts,Canvas.tsx,Editor.tsx,editor.ts,editor.test.ts}`; Modify `src/web/phone/{phone.css,text.ts}`

**Produces:**
```ts
export function floodFill(data: Uint8ClampedArray, width: number, height: number, x: number, y: number, rgb: [number, number, number]): void  // scanline, tolerance 64 per channel
export function renderDrawing(ctx: CanvasRenderingContext2D, ops: Drawing): void  // white sheet CANVAS×CANVAS, replays ops
export function addOp(ops: Drawing, op: Op): { ops: Drawing; refused: boolean }    // refused when MAX_OPS or MAX_DRAWING_BYTES would be passed
export function thin(points: number[]): number[]                                  // drops points closer than 3 units
export function Picture(props: { ops: Drawing }): JSX.Element                     // read-only, for guess and reveal
export function Editor(props: { initial: Drawing; disabled: boolean; onChange(ops: Drawing): void }): JSX.Element
```

Editor: square canvas, `touch-action: none`, pointer events with capture, one pointer at a time. Tools «олівець», «гумка», «заливка», фігури (лінія, прямокутник, еліпс, трикутник; a «залити» toggle), three widths, «скасувати», «очистити»; 12 colours in two rows. A shape is previewed while dragged and added on release; a tap without drag adds no shape. All buttons ≥ 44 px and the whole screen fits 360×640 without scrolling.

- [ ] **Step 1: Tests:** `floodFill` stays inside a drawn square and leaves the outside white; filling with the same colour returns; `addOp` refuses at the limits and keeps the old ops (Review Focus 5); `thin` keeps the first and last point; a drawing from `addOp` always passes `parseDrawing`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS, `npm run typecheck`. **Step 5:** Commit `feat(phone): drawing editor`.

### Task 7: Playing and the reveal

**Files:** Create `src/web/phone/{Play.tsx,Reveal.tsx,draft.ts}`; Modify `src/web/phone/{PhoneApp.tsx,phone.css,text.ts}`, `e2e/online.mjs`

**Consumes:** `PhoneSession`, `Editor`, `Picture`.

`Play`: task prompt, timer from `deadline - now`, step «2 / 6», «Готово» / «Змінити», who is still busy. A draft goes to the server every 5 s when changed, at 1 s left and when the page is hidden; it is also kept with `read`/`write` under `phone.<code>.<step>` and restored from there or from `task.draft` (Review Focus 1). `Reveal`: the entries of the chain with author names (deck: «Гра»), «Далі» for the host, «Ще раз» when all is shown. Test ids: `phone-text`, `phone-canvas`, `phone-ready`, `phone-reveal`, `phone-next`, `phone-again`. `fatal` states use `Notice`-like screens with texts from `text.ts`.

- [ ] **Step 1: Write the failing e2e** `phoneGame()`: two browser phones at 360×640: create, open the link, «Почати»; six steps (draw by dragging on the canvas with a stroke, a shape and a fill; type guesses; reload one phone mid-drawing and assert the canvas is not blank); «Далі» to the end, both see the same entries; «Ще раз», a third phone joins, start, one round with three; assert `document.documentElement.scrollHeight <= 640` on the drawing screen; `shot()` of lobby, drawing and reveal.
- [ ] **Step 2:** `npm run e2e` — FAIL. **Step 3:** Implement. **Step 4:** `SHOTS=<scratchpad>/shots npm run e2e` — PASS; look at the screenshots. **Step 5:** Commit `feat(phone): play and reveal`.

**Stage 1 ends here: the game is playable by link.**

### Task 8: Invitations in the hub

**Files:** Create `src/server/PhoneInvites.ts`, `src/server/PhoneInvites.test.ts`; Modify `src/server/{HubDO.ts,PhoneRoomDO.ts}`

**Produces:**
```ts
export class PhoneInvites {   // keys `pinv:<code>:<id>` and `ppair:<from>:<to>`
  constructor(store: Store, people: People)
  setOrigin(origin: string): void
  invite(from: number, to: number, code: string, now: number): { calls: Call[]; sent: boolean }
  delivered(code: string, to: number, message: number | null, refused: boolean): Call[]
  decline(id: number, code: string): { calls: Call[]; nick: string } | null
  withdraw(from: number, to: number): Call[]
  report(r: PhoneReport, now: number): Call[]
  expire(now: number): Call[]
  nextExpiry(): number | null
}
// HubDO
phoneInvite(from: number, ref: string, code: string, origin: string): Promise<Invited | null>
phoneDecline(id: number, code: string): Promise<boolean>
phoneReport(report: PhoneReport): Promise<void>
```

Message: `📞 <нік> кличе в Зламаний телефон`, buttons «⚔️ Грати» (web_app `/phone/r/CODE`) and «Не зараз» (`pn:CODE`). Several friends may be invited into one room. One open invitation per friend across all three games: `phoneInvite` also withdraws the Conquest and Head Bash ones, and `makeInvite` and `makeArenaInvite` withdraw this one. A report with `playing` or `full` closes the open invitations («запрошення вже неактуальне»); `over` befriends every pair of different accounts. Block and «дозвіл писати» work as in `HubCore.invite`. `PhoneRoomDO` reports only when status, `full` or players change, without making the room wait (as `RoomDO.tellHub`).

- [ ] **Step 1: Tests:** two friends invited to one room both stay open; a second invite of the same friend replaces the first; a block is silent (`sent: true`, no call); no permission → `sent: false`; decline edits the message once, only for the invitee; start and full close the rest; `over` with three players makes all pairs friends, not an account with itself; expiry after `INVITE_MS`; no Telegram id in any message text or button.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** `npx vitest run src/server && npm run typecheck` — PASS (existing hub tests unchanged). **Step 5:** Commit `feat(phone): invitations and friends`.

### Task 9: Calling friends from the app and the bot

**Files:** Modify `src/server/{index.ts,bot.ts,bot.test.ts}`, `src/shared/{validate.ts,validate.test.ts}`, `src/web/friends.ts`, `src/web/phone/{PhoneApp.tsx,Lobby.tsx}`, `e2e/online.mjs`

**Produces:** `POST /api/phone/invite` `{ tg, friend, code }` → `Invited` (401 unknown player, 404 no such friend or room not waiting; parsed by `parseInvite` with `code` required); `invitePhone(friend: string, code: string): Promise<Invited>`; bot callback `pn:CODE`.

`/phone/play/REF` makes a room, invites and replaces the address with `/phone/r/CODE`. The lobby shows `FriendRow`, «покликано» / «надішліть посилання» and who declined; a phone player asks `askToWrite` as `Room.tsx` does.

- [ ] **Step 1: Tests:** bot unit test for `pn:`; e2e `phoneCalls()` with the faked Telegram: two accounts play once by `startapp=p_CODE`, appear as friends, one calls the other from the lobby, the message has «Грати», one tap seats them; decline shows in the lobby.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** `npm test && npm run typecheck && npm run e2e` — PASS. **Step 5:** Commit `feat(phone): call friends`.

### Task 10: Documents

**Files:** Modify `AGENTS.md`, `README.md`, `docs/superpowers/specs/2026-12-23-games-bot-design.md`, the spec if the code differs.

- [ ] **Step 1:** `AGENTS.md`: the game in the intro, «How it works», «Where to change what» (deck, rules, texts of the phone game); replace «more than two means redesigning» with a pointer to `PhoneInvites`; migration `v3` in «Do not break». `README.md`: the game and its address. Bot design: the third button, invitations to several friends.
- [ ] **Step 2:** `npm test && npm run typecheck && npm run e2e` — PASS. `npm run dev:server` with `scripts/telegram-setup.ts` is not run: it changes the live bot.
- [ ] **Step 3:** Commit `docs: the broken phone game`, push the branch. Tell the owner what only a real phone and Telegram can check: drawing by finger, swipes not closing the Mini App, invitations.
