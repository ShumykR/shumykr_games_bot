# Guide for AI agents

Conquest is a turn-based strategy game for two, played by link, by quick match or against an offline bot, in the
browser and as a Telegram Mini App. It is the first game of a planned hub.
Live: https://shumykr-games.headbash.workers.dev, bot [@shumykr_games_bot](https://t.me/shumykr_games_bot).

**A push to `main` publishes to real players** once CI passes. Work on a branch, and do not push to `main`
unless the owner has agreed to it. The owner writes in Ukrainian: answer in Ukrainian.

## Read next

| For | See |
| --- | --- |
| Setup, secrets, deployment, Telegram | [README.md](README.md) |
| Game rules and why they are so | [design](docs/superpowers/specs/2026-12-23-conquest-online-design.md) |
| The bot that joins the games (Conquest and Head Bash) | [design](docs/superpowers/specs/2026-12-23-games-bot-design.md) |
| Balance results and rejected ideas | [docs/balance.md](docs/balance.md) |
| Building or adding maps | [scripts/maps/README.md](scripts/maps/README.md) |

Where a document and the code disagree, the code is right: fix the document. The implementation plan in
`docs/superpowers/plans` is history.

## Commands

Node 22. There is no linter or formatter: match the code around you (no semicolons, single quotes, 2 spaces).

```sh
npm run typecheck            # app, scripts and Worker
npm test                     # unit tests, 2-3 min; one file: npx vitest run src/engine/rules.test.ts
npm run e2e                  # about 1 min; two phones play online, Telegram (faked), offline. Global Playwright
npm run dev:server           # the built game with its server on :8787; `npm run dev` adds live reload
npm run simulate -- --map ukraine --games 2000   # balance, bot against bot
```

Before publishing, typecheck, tests and e2e must pass. CI runs the same.
To look at one screen, stage a bot match: `/bot?map=usa&seed=5&first=0&hand=airborne,fortify`.

## How it works

- `src/engine`: pure rules. `applyAction(map, state, player, action, rng)` returns a new state and events, or
  throws `GameError`. `viewFor` and `eventsFor` strip what a player may not see.
- `src/server`: a Worker. Each room is a Durable Object: `RoomCore` is the logic, pure and tested; `RoomDO` is a
  thin shell with sockets, storage and the alarm. `QueueCore` and `QueueDO` pair up quick matches. `HubDO` (one object) knows who has
  played with whom (`People`) and carries invitations through the bot: to Conquest (`HubCore`; friends' rooms report to it, quick
  matches do not) and to Head Bash (`ArenaCore`; `arenaApi.ts` makes lobbies there and the alarm reads their events). `bot.ts` is
  the Telegram webhook, `initData.ts` checks Telegram's signature.
- `src/shared`: the wire protocol and its validation.
- `src/web/session`: `OnlineSession` and `LocalSession` (the bot) share the interface `MatchSession`, so the
  match screen does not know which it shows. `link.ts` reconnects.
- `src/web/match`: `playback.ts` animates events *behind* the newest state. Moves are always made against the
  newest state, never the one on screen.
- An online move: the client sends an action with the room `version`; the server applies it and broadcasts a
  whole snapshot plus events. A wrong version gets `stale`.

## Where to change what

| Change | Place |
| --- | --- |
| Balance numbers | `src/engine/config.ts`, then `npm run simulate` and update `docs/balance.md` |
| A rule | `src/engine/rules.ts`; also the bot, the rules screen (`src/web/screens/Rules.tsx`) and the design |
| A new message or field | `src/shared/protocol.ts` **and** `validate.ts`, else it is dropped |
| Any text on screen | `src/web/i18n.ts`, in both languages |
| Animation speed | `src/web/match/playback.ts`; keep the bot's pauses in `src/web/session/local.ts` in step |
| Unit caps, regions, sea links | `scripts/maps/<map>.ts`, then `npm run build:maps`; never edit `src/maps/*.json` |
| Telegram behaviour | client `src/web/telegram.ts`, bot `src/server/bot.ts`, bot settings `scripts/telegram-setup.ts` |
| Friends and invitations | `src/server/People.ts`, `HubCore.ts`, for Head Bash `ArenaCore.ts`; client `src/web/friends.ts`, `/play/REF` in `src/web/screens/Play.tsx` |

## Do not break

- The bot may write only to those who have played with the inviter and let it write. A failing hub, Telegram or
  Head Bash never touches a match.
- The server decides everything online: dice, deck, rules. The opponent's cards, seat tokens and Telegram ids
  never reach another player.
- `src/engine` and `src/bot` import nothing from web, server, DOM or Node. Randomness only through `Rng`.
- Rooms outlive deployments. New fields in `RoomData` or `GameState` must be optional, and an installed app may
  talk to a newer server. A new Durable Object class needs a new migration in `wrangler.jsonc`; never edit `v1` or `v2`.
- Head Bash (`ShumykR/head-bash`) is a separate game with its own server; its API contract is `docs/integration` there. Both know the
  same key: `HBA_API_KEY` here, `BOT_API_KEY` there. Its `server/wrangler.toml` names the bot.
- Do not rename the Worker (`name` in `wrangler.jsonc`): that changes the address, and players, the bot and
  @BotFather point at it.
- Do not change the territories of a published map: rooms hold them. Give the new version a new id and keep the old one
  in `src/maps/legacy` (as `europe` and `world`, replaced by `europe2` and `world2`).
- The map of Europe has no Russia. Europe and the World are not distorted, and countries are merged only if tiny.
- Crimea with Sevastopol belongs to Ukraine on every map (tested). On the map of Ukraine only Kyiv has cap 5.
- Phones first: works at 360×640, touch targets of 44 px, insets through `--safe-*` and height through
  `--screen-height` (Telegram overrides both). Players differ by shape, not only by colour.
- Outside Telegram nothing is loaded from other sites. The game against the bot works offline.
- Secrets live only in GitHub and Cloudflare. Never print them or ask for them in a chat.
- Never skip or weaken a test to get green.

## Traps

- Plain Node cannot import the engine: its imports have no extensions. `scripts/simulate.ts` bundles it first.
  `scripts/telegram-setup.ts` works only because `initData.ts` imports nothing.
- `npm run e2e` tests the built app. The service worker exists only in the build, and an update takes over at
  the next start, so an open page may still show the old version.
- e2e uses reduced motion, so most animations are not covered by it. The dice are.
- A real phone and real Telegram cannot be tested here: ask the owner to check, and say so.

## State and plans

Works: online by link and quick match, four maps, bot, PWA, Telegram bot and Mini App, calling friends
through the bot to Conquest and Head Bash, automatic deployment.
Known gaps: no rate limit on creating rooms; on the map of Ukraine the leader is hard to catch.
Rooms made inside Head Bash itself make no friends: its API reports only the lobbies of the bot.
Next, when the owner asks: statistics and ratings (the hub already knows the players). All games should share one domain, because Telegram
limits Mini App methods to the app's own domain.
