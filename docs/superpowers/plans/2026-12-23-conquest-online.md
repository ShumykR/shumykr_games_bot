# Conquest Online Implementation Plan

> **Done. Kept as history:** for the current state see `AGENTS.md`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A mobile-first web strategy game where two people play Conquest online by link, on four maps, with a secondary offline bot.

**Architecture:** One TypeScript package. A pure rules engine is shared by the web client, the bot and an authoritative Cloudflare Worker, where each room is a Durable Object. The room's logic is a pure class (`RoomCore`), so it is testable without the Workers runtime; the Durable Object is a thin shell.

**Tech Stack:** TypeScript (strict), React, Vite, Vitest, Playwright (preinstalled globally, do not install browsers), Cloudflare Workers + SQLite Durable Objects, wrangler; topojson / d3-geo for the map build only.

**Spec:** `docs/superpowers/specs/2026-12-23-conquest-online-design.md`

## Global Constraints

- Rules, numbers and card effects come from the spec, verbatim. Balance numbers live only in `src/engine/config.ts`.
- `src/engine`, `src/bot` import nothing from `web`, `server`, DOM, Node or Workers. Randomness only through an injected `Rng`.
- Dice, deck and rules run on the server online. Opponent card types and opponent draw choices never reach a client.
- Crimea (with Sevastopol) belongs to Ukraine on every map.
- Usable at 360×640 portrait up to desktop; touch targets at least 44 px; `env(safe-area-inset-*)` respected.
- UI copy in Ukrainian (default) and English, all through `src/web/i18n.ts`; no literal copy in components.
- Players: blue (bright, not dark) is player 0, red is player 1, neutral grey; colour is never the only signal (marker shape differs too).
- Original artwork only. No assets from the reference game.
- No analytics, no external requests at runtime (fonts are bundled or system).
- Commit messages end with the two attribution lines given in the dispatch. No model names anywhere in the repository.

## Review Focus

1. Double tap or resend of an action: applied once; the second gets an error and state is unchanged. (Task 4)
2. The creator opens their own invite link in a second tab: same seat, the older socket is closed; they do not become their own opponent. (Task 4)
3. A third person opens the link: a clear "room is full" screen. (Tasks 4, 5)
4. Phone sleeps mid-game: on wake the client reconnects and shows the current state and the correct remaining time, using the server clock. (Task 5)
5. No free room for reinforcements: the turn can still be finished. (Tasks 1, 3)

## Shared contracts

```ts
// src/engine/types.ts
export type PlayerId = 0 | 1
export type Phase = 'attack' | 'maneuver' | 'reinforce' | 'draw' | 'over'
export type CardType = 'assault' | 'airborne' | 'fortify' | 'sabotage' | 'mobilize' | 'retreat'
export type Rng = () => number // [0,1)
export interface L10n { uk: string; en: string }
export interface TerritoryDef { id: string; name: L10n; path: string; label: [number, number]; cap: number; neighbors: string[]; region: string }
export interface RegionDef { id: string; name: L10n; bonus: number }
export interface MapDef { id: MapId; name: L10n; width: number; height: number; territories: TerritoryDef[]; regions: RegionDef[]; seaLinks: [string, string][] }
export type MapId = 'ukraine' | 'europe' | 'usa' | 'world'
export interface Cell { owner: PlayerId | null; units: number }
export interface GameState {
  mapId: MapId; round: number; first: PlayerId; current: PlayerId; phase: Phase
  cells: Record<string, Cell>
  capitals: [string, string]; capitalClaimed: [boolean, boolean]
  hands: [CardType[], CardType[]]; drawChoice: CardType[] | null
  captured: boolean; cardPlayed: boolean
  assault: boolean; retreat: boolean; mobilize: boolean
  fortified: [string | null, string | null]
  reinforcements: number // available in the 'reinforce' phase, else 0
  winner: PlayerId | 'draw' | null; endReason: 'elimination' | 'rounds' | 'resign' | 'timeout' | null
}
export type Action =
  | { t: 'attack'; from: string; to: string }
  | { t: 'card'; card: CardType; target?: string; from?: string } // airborne: from+target; fortify, sabotage: target
  | { t: 'endAttack' }                                  // -> maneuver
  | { t: 'maneuver'; from: string; to: string; count: number } // -> reinforce
  | { t: 'skipManeuver' }                               // -> reinforce
  | { t: 'reinforce'; placements: Record<string, number> }     // -> draw or next turn
  | { t: 'pickCard'; index: number }
  | { t: 'resign' }
export type GameEvent =
  | { t: 'attack'; player: PlayerId; from: string; to: string; attack: number[]; defense: number[]; success: boolean; moved: number; airborne: boolean }
  | { t: 'card'; player: PlayerId; card: CardType; target?: string }
  | { t: 'draw'; player: PlayerId; card: CardType | null } // null = hidden from this viewer
  | { t: 'maneuver'; player: PlayerId; from: string; to: string; count: number }
  | { t: 'reinforce'; player: PlayerId; placements: Record<string, number> }
  | { t: 'turn'; player: PlayerId; round: number }
  | { t: 'over'; winner: PlayerId | 'draw' }
export interface GameView extends Omit<GameState, 'hands' | 'drawChoice'> {
  you: PlayerId; hand: CardType[]; opponentCards: number; drawChoice: CardType[] | null // null unless yours
}

// src/engine/index.ts
createGame(map: MapDef, rng: Rng, first?: PlayerId): GameState
applyAction(map: MapDef, s: GameState, player: PlayerId, a: Action, rng: Rng): { state: GameState; events: GameEvent[] } // pure; throws GameError(code)
finishTurn(map: MapDef, s: GameState, rng: Rng): { state: GameState; events: GameEvent[] } // timeout: skip, auto-reinforce, random pick
forfeit(s: GameState, loser: PlayerId, reason: 'resign' | 'timeout'): GameState
autoPlacements(map: MapDef, s: GameState | GameView, player: PlayerId): Record<string, number>
incomeFor(map: MapDef, s: GameState | GameView, player: PlayerId): number
attackTargets(map: MapDef, s: GameState | GameView, from: string, airborne?: boolean): string[]
attackDice(s: GameState | GameView, from: string): number   // includes assault
defenseDice(s: GameState | GameView, id: string): number    // includes capital, fortify
winChance(attackDice: number, defenseDice: number): number  // exact
viewFor(s: GameState, player: PlayerId): GameView
eventsFor(events: GameEvent[], player: PlayerId): GameEvent[]

// src/bot/index.ts
chooseAction(map: MapDef, view: GameView, rng: Rng): Action

// src/shared/protocol.ts
export interface Profile { nick: string; avatar: number } // nick 1..16 after trim, avatar 0..11
export type Emote = 'hi' | 'gg' | 'wow' | 'think' | 'laugh' | 'cry'
export type ClientMsg =
  | { t: 'hello'; token: string; profile: Profile }
  | { t: 'action'; version: number; action: Action } // version must equal the room's, else error 'stale'
  | { t: 'emote'; emote: Emote } | { t: 'rematch' }
export interface RoomSnapshot {
  code: string; mapId: MapId; status: 'waiting' | 'playing' | 'over'; seat: PlayerId
  players: [PlayerInfo | null, PlayerInfo | null]; rematch: [boolean, boolean]
  view: GameView | null; version: number; deadline: number | null; now: number // server ms
}
export interface PlayerInfo extends Profile { online: boolean }
export type ServerMsg =
  | { t: 'room'; room: RoomSnapshot; events: GameEvent[] } // sent after every change
  | { t: 'emote'; from: PlayerId; emote: Emote }
  | { t: 'error'; code: 'full' | 'not_found' | 'stale' | 'illegal' | 'bad_message' | 'replaced' }
```

HTTP: `POST /api/rooms {mapId}` → `{code}` (6 characters, no 0/O/1/I/L); `GET /api/rooms/:code/ws`; `GET /api/queue/ws?map=any|<MapId>` with first message `{token}`, answer `{t:'matched', code}`. Invite page: `/r/:code`.

---

### Task 1: Project scaffold and rules engine

**Files:** `package.json`, `tsconfig.json`, `vite.config.ts`, `.gitignore`, `src/engine/{types,config,odds,setup,rules,view,index}.ts`, `src/engine/testMap.ts` (hand-made 16-territory map, 4 regions), tests `src/engine/*.test.ts`.

**Produces:** everything under `src/engine` in Shared contracts. Scripts: `test`, `typecheck`, `dev`, `build`.

Decisions the spec leaves open:
- Excess units above the target's cap stay behind; the target always gets at least 1.
- `attack`, `endAttack` only in `attack`. Cards: `assault`, `airborne`, `retreat` in `attack`; `sabotage` in `attack`/`maneuver`; `fortify`, `mobilize` in any of the first three phases. In `reinforce`, `mobilize` adds 2 at once.
- `assault` and `retreat` are consumed by the next attack, and expire when the attack phase ends.
- Airborne: distance exactly 2 in the neighbour graph; otherwise a normal attack from a territory with at least 2 units.
- Capital claim draws one random card immediately if the hand has room. End-of-turn draw is skipped when the hand is full. `draw` phase exists only for the player behind on territories.
- Reinforce accepts a total from 0 to `reinforcements`; no cell above cap.
- `round` increases after the second player's turn; after round 10 the game is over.
- `createGame` must always terminate: retry placement up to a bound, then relax capital distance.

- [ ] Write failing tests covering: `winChance` table (2v1 .838, 3v2 .779, 3v3 .454, 4v4 .460, ±.001); setup counts 6/7, capital distance ≥3, capital 3 units and cap ≥4; tie fails the attack; success and failure unit movement, including cap overflow; each illegal move throws a `GameError` and leaves the input state deeply unchanged; income (ceil half + regions, −2 without capital, min 1); every card; draw choice for the trailing player; hand limit 3; one card per turn; zero room for reinforcements still finishes the turn; elimination, round-10 and tie-break results; `viewFor`/`eventsFor` never contain opponent cards; 200 random full games on the test map finish with all invariants holding (units between 1 and cap, cells unchanged in number).
- [ ] Run them, see them fail; implement; `npm test && npm run typecheck` pass.
- [ ] Commit.

### Task 2: Map pipeline and Ukraine

**Files:** `scripts/maps/build.ts`, `scripts/maps/ukraine.ts` (config), `scripts/maps/README.md`, output `src/maps/ukraine.json`, `src/maps/index.ts`, `src/maps/maps.test.ts`.

**Produces:** `getMap(id: MapId): MapDef`, `MAP_IDS: MapId[]` (available maps only); script `build:maps`.

- Source: Natural Earth GeoJSON downloaded into git-ignored `.cache/maps`. Outputs are committed; the app never downloads.
- Config per map: projection, territories as lists of source feature ids, regions, cap, sea links, optional label nudge. The pipeline builds shared topology, merges, simplifies, drops tiny islands, and outputs rounded coordinates in a frame whose longer side is 1000. Shared borders must stay gap-free. Neighbours come from topology plus sea links. Label = pole of inaccessibility.
- Ukraine: 25 territories; Kyiv city merged with the oblast, Sevastopol with Crimea. Five regions as in the spec. Regions bonus 1–3; caps 2–5 by population, only Kyiv has 5; sea link Odesa–Crimea. Crimea is linked to Kherson by land.

- [ ] Failing tests for every available map: connected; symmetric neighbours; no self or duplicate neighbours; each territory in exactly one existing region; caps 2–5; bonus 1–3; labels at least 44 units apart; non-empty path; label inside the frame; JSON under 150 KB. Ukraine: 25 ids, contains `crimea`. 200 random games complete.
- [ ] Implement; render each map to PNG with Playwright into the scratch directory and look at it; fix gaps and bad labels. Commit.

### Task 3: Match screen (local)

**Files:** `index.html`, `src/web/{main,App,i18n,theme.css}`, `src/web/session/{types,local}.ts`, `src/web/match/{MatchScreen,MapView,Hud,ActionBar,DiceOverlay,ReinforceControls,useMatchUi}.tsx?`, tests for `useMatchUi` logic and `local.ts`, `scripts/shots.mjs`.

**Produces:** 
```ts
export interface MatchSession {
  subscribe(fn: (u: SessionUpdate) => void): () => void
  act(a: Action): void; emote(e: Emote): void; rematch(): void; leave(): void
}
export interface SessionUpdate { room: RoomSnapshot; events: GameEvent[]; error?: string; connection: 'ok' | 'reconnecting' | 'closed' }
```
`LocalSession(mapId, profile, opponentPolicy)` implements it in the browser. `scripts/shots.mjs` captures named states at 390×844, scale 2.

- Look: vivid sea with subtle wave texture, thick dark coastlines with an offset shadow, light shore glow, round "3/4" counters for blue and rounded-square ones for red, dashed sea links, capital star, region tint on the frame of the territory. Chunky, playful, readable. Bottom bar within thumb reach.
- Pan and pinch with Pointer Events; a drag never triggers a tap; double tap or a button resets the view. Counters keep a constant screen size.
- Attack: tap own cell with ≥2 units → targets highlighted with win chance; tap a target attacks. Dice overlay about 900 ms, tappable to skip.
- Maneuver: source → destination → stepper for the count. Reinforce: tap to add, minus to undo, Auto, Finish. All include a hint line saying what to do now.
- Local opponent for now: a simple random legal policy.

- [ ] Failing tests for the selection state machine: select, retarget, deselect, phase change clears selection, reinforcement stepper respects cap and total, zero room can finish.
- [ ] Implement; full game playable by Playwright at 360×640; run `shots.mjs`; inspect the images; fix overlaps. Commit.

### Task 4: Authoritative server

**Files:** `src/shared/{protocol,validate}.ts`, `src/server/{RoomCore,RoomDO,QueueCore,QueueDO,index}.ts`, `wrangler.jsonc`, tests `src/server/*.test.ts`, `scripts/server-smoke.mjs`.

**Produces:** the HTTP and WebSocket interface above; `npm run dev:server` (wrangler, port 8787, serves `dist` with SPA fallback).

- `RoomCore` is pure: explicit `now` and `rng`, `toJSON`/`fromJSON`, returns outgoing messages per seat. The DO persists after each change, uses WebSocket hibernation and alarms.
- Turn time 90 000 ms, new deadline each turn. Timeout → `finishTurn`; the third consecutive timed-out turn → `forfeit('timeout')`. Any legal action by the player resets their counter.
- `token` is secret: identifies the seat, is never sent to anyone. A second socket with the same token replaces the first (`replaced`).
- Every client message is validated at runtime; max 4 KB; unknown shapes → `bad_message`, never an exception. Emotes at most one per second.
- Rematch needs both; the other player goes first. Unstarted rooms and finished rooms are deleted after 1 hour.
- Queue: pairs different tokens with compatible maps (`any` matches everything; both `any` → random map).
- Server randomness from `crypto.getRandomValues`.

- [ ] Failing tests: join, reconnect by token, third visitor `full`, action by the wrong player, stale version and duplicate action, timeout, three timeouts, counter reset, JSON round-trip mid-game, no opponent cards or tokens in any outgoing JSON over 50 random games, rematch, queue pairing, malformed messages.
- [ ] Implement. `server-smoke.mjs` starts wrangler, plays a full game with two WebSocket clients, restarts wrangler mid-game and continues. Commit.

### Task 5: Online play in the app

**Files:** `src/web/session/online.ts`, `src/web/screens/{Home,MapPicker,Lobby,Queue,Result,Profile}.tsx`, `src/web/{router,storage}.ts`, `e2e/online.mjs`.

- Home: "Play with a friend", "Quick match", "Play the bot", profile, language. First visit gets a generated nick; no forced form.
- Lobby: code, link, Share (Web Share API, copy fallback). Joining a link takes one tap.
- Client reconnects with backoff 0.5 s to 5 s, and at once on `visibilitychange`/`online`; shows a banner. Timer uses the server clock offset. Unknown and full rooms have their own screens.
- Queue offers the bot after 20 s and says plainly it is a bot. Searching continues until the player chooses.
- Opponent presence, emotes, resign with confirmation, result screen with statistics and rematch.

- [ ] `npm run e2e`: two phone contexts create, join, and play to the end; one goes offline mid-game and returns; a third gets "full"; the creator's second tab does not take the free seat.
- [ ] Implement; screenshots of both phones side by side. Commit.

### Task 6: Cards, capitals, regions and animation in the interface

**Files:** `src/web/match/{CardHand,DrawChoice,RegionPanel,Tutorial}.tsx`, updates to match files.

- Hand of cards with name, icon and one-line effect; unusable ones are dimmed with the reason. Targeted cards enter a targeting mode with cancel. Opponent card count in the HUD.
- Region panel: bonus, owner progress, tap to highlight on the map. HUD shows the income breakdown.
- Opponent actions are animated in order and never block the player longer than 1.5 s behind the server state. `prefers-reduced-motion` honoured.
- Tutorial: four short hints on the first match, skippable; rules page reachable from home and match.

- [ ] Tests for targeting state and event queue catch-up; implement; screenshots of each state. Commit.

### Task 7: World, Europe and USA

**Files:** `scripts/maps/{world,europe,usa}.ts`, `src/maps/{world,europe,usa}.json`, map picker previews.

- World 38–44 territories by continents (large countries split, small merged; every country of at least 5 000 km² except Antarctica assigned to a territory). Europe 32–38 with the spec's six regions, including Ukraine with Crimea. USA 33–38 with small north-eastern states merged, Alaska and Hawaii as insets joined by sea links.
- Real sea crossings only where they help play; each region has 2–5 entrances. Labels must be reachable: on crowded parts enlarge the frame rather than shrink counters.

- [ ] Task 2's tests cover the new maps; add: the source feature for Crimea is in a Ukrainian or East-European territory containing Ukraine, never in a Russian one. Render, inspect, commit.

### Task 8: Bot and balance

**Files:** `src/bot/{index,index.test}.ts`, `scripts/simulate.ts`, `docs/balance.md`; local session uses the bot.

- One level: values attacks by win chance, region completion and denial, capital threat, and exposure after the move; reinforces borders; uses cards and maneuver. Decision under 50 ms.
- Simulation: 2 000 games per map; reports first-player win rate (target 45–55%), win rate of the leader after round 5 (at most 80%), average final gap, eliminations, turns. Tune `config.ts`, and where needed single territory caps (Kyiv stays the only 5 in Ukraine; record each deviation from population); if a target is missed, report it with a proposed rule change.

- [ ] Tests: always legal over 200 games per map; beats the random policy at least 90% of 200 games. Implement, simulate, tune, record. Commit.

### Task 9: Install, polish, release readiness

**Files:** `public/manifest.webmanifest`, icons, service worker, `README.md`, `.github/workflows/ci.yml`.

- Installable; app shell and bot games work offline; `/api` is never cached; a new version does not break a running match.
- README in Ukrainian: run, test, architecture, deploy steps to Cloudflare.
- CI: typecheck, test, build.

- [ ] Offline bot game verified in Playwright; all suites pass; initial JS under 150 KB gzip, excluding maps. Commit.
