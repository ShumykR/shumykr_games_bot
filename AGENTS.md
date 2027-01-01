# Guide for AI agents

Conquest is a turn-based strategy game for two, played by link, by quick match or against an offline bot, in the
browser and as a Telegram Mini App. It is the first game of a hub: the bot and the screen `/games` also lead to Head Bash and to six
games that live here too, Ukrainian only: the broken phone («Зламаний телефон», 2–8 players draw and guess), submarines
(«Тихий хід», two boats with crews of 1–4), the bear («Ведмідь на велосипеді», 1–5 players move one bear in 3D), the crowd («Натовп на
ярмарку», up to 10 players hide among forty guests and expose one another), the railway («Колія», 1–6 players lay rails before a moving train)
and the kitchen («Зламана кухня», 1–8 players finish one another's dishes without knowing what they are).
Live: https://shumykr-games.headbash.workers.dev, bot [@shumykr_games_bot](https://t.me/shumykr_games_bot).

**A push to `main` publishes to real players** once CI passes. Work on a branch, and do not push to `main`
unless the owner has agreed to it. The owner writes in Ukrainian: answer in Ukrainian.

## Read next

| For | See |
| --- | --- |
| Setup, secrets, deployment, Telegram | [README.md](README.md) |
| Game rules and why they are so | [design](docs/superpowers/specs/2026-12-23-conquest-online-design.md) |
| The broken phone: rules and why | [design](docs/superpowers/specs/2026-12-26-broken-phone-design.md) |
| The bot that joins the games | [design](docs/superpowers/specs/2026-12-23-games-bot-design.md) |
| The bear on a bicycle: rules and why | [design](docs/superpowers/specs/2026-12-30-bear-design.md) |
| Submarines («Тихий хід»): rules and why | [design](docs/superpowers/specs/2026-12-30-submarines-design.md) |
| The crowd («Натовп»): rules and why | [design](docs/superpowers/specs/2026-12-31-crowd-design.md) |
| The railway («Колія»): rules and why | [design](docs/superpowers/specs/2026-12-31-rail-design.md) |
| The broken kitchen («Зламана кухня»): rules and why | [design](docs/superpowers/specs/2026-12-31-kitchen-design.md) |
| The forgery («Підробка»), not built yet | [design](docs/superpowers/specs/2027-01-01-forgery-design.md) |
| Ideas for new games, not agreed yet | [ideas](docs/superpowers/specs/2026-12-30-game-ideas.md) |
| Balance results and rejected ideas | [docs/balance.md](docs/balance.md) |
| Building or adding maps | [scripts/maps/README.md](scripts/maps/README.md) |

Where a document and the code disagree, the code is right: fix the document. The implementation plan in
`docs/superpowers/plans` is history.

## Commands

Node 22. There is no linter or formatter: match the code around you (no semicolons, single quotes, 2 spaces).

```sh
npm run typecheck            # app, scripts and Worker
npm test                     # unit tests, 2-3 min; one file: npx vitest run src/engine/rules.test.ts
npm run e2e                  # about 2 min; two phones play online, Telegram (faked), offline. Global Playwright
                             # faster: npx vite build, then PART=1, 2 and 3 of node e2e/online.mjs at the same time
npm run crowd                # a full evening on this machine: 10 bears, 20 riders, others opening games; needs a built dist
npm run dev:server           # the built game with its server on :8787; `npm run dev` adds live reload
npm run simulate -- --map ukraine --games 2000   # balance, bot against bot
npm run simulate:crowd       # rounds of the crowd between computer players: how many accusations are wrong
npm run simulate:rail        # rides of the railway by players who think for so long: do they arrive
npm run simulate:kitchen     # evenings of the broken kitchen: how often does the order come through to the last cook
npm run simulate:sub         # the same for submarines; --a and --b take wolf or cadet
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
- `src/shared`: the wire protocol and its validation; `games.ts` lists the games for the bot, `/games` and the bot's settings.
- `src/web/session`: `OnlineSession` and `LocalSession` (the bot) share the interface `MatchSession`, so the
  match screen does not know which it shows. `link.ts` reconnects.
- The broken phone: `src/phone` is pure rules, deck and the drawing format; `PhoneRoomCore` and `PhoneRoomDO` are its room
  (drawings are stored apart from the rest, one key each); `shared/phoneProtocol.ts` and `phoneValidate.ts` its wire; `src/web/phone`
  its screens and editor, loaded only when opened.
  A chain is forwarded as one picture drawn by the player's app; in Telegram `server/album.ts` has the bot send it to
  that same player, and keeps nothing.
- Games for a company (the phone, submarines, the bear, the crowd, the railway, the kitchen) share `party.ts` (seats, coming back, the host), `PartyRoomDO` (sockets, storage, alarm)
  and `PartyInvites` (several invitations per room; `PARTY_GAMES` holds each game's words, address and stored keys).
- Submarines: `src/sub` is pure rules (both orders of a turn come together), `crew.ts` (who works which instrument), the tracing paper and
  the computer captain, which gets only `viewFor`. `SubRoomCore` keeps one shared order per boat and takes from each player only what is in
  their hands; the enemy's place is in no message before the end (tested). `src/web/sub` is loaded only when opened: `session.ts` is a match
  without a server, `online.ts` a room; `Match` shows both.
- The bear (`/bear`; the next steps are in its design): `src/bear` moves the ride in steps of `DT`, without chance, so that the server and
  a phone count alike. `BearRoomDO` has a timer that runs only during a ride; `src/web/bear/online.ts` counts ahead of the server and slides to it;
  `scene.ts` draws with three.js. The game needs the network, so its heavy files are kept out of the precache (`vite-plugins.ts`).
- The crowd (`/crowd`): `src/crowd/field.ts` is the places and the ways round them, `fair.ts` a round
  that goes in beats of 0.25 s, `rival.ts` a computer player, which gets only `viewFor`. People move by `Leg`s ("these points, from this moment"), alike for guests and
  players: nothing in the view may tell them apart (tested). `CrowdRoomCore` plays three rounds, sends what is new since the last beat (`newsFor`), and during a round tells nobody
  who has come or gone: `lead` gives the guest to the computer. `src/web/crowd/session.ts` is a round without a server, `online.ts` one in a room, both a `Game` for `Stage.tsx`;
  `scene.ts` is the pop-up book in three.js.
- The railway (`/rail`): `src/rail/field.ts` makes the carpet, `visits.ts` is the vacuum cleaner, the goat and the dark, `ride.ts` is the ride in ticks of 0.1 s, moved only by
  `touch`, `draw` and `goOn`, `helper.ts` the computer's helper, `pilot.ts` plays by touches for tests and the simulation. `src/web/rail/session.ts` is a ride without a server,
  `online.ts` one in a room, both a `Game` for `Stage.tsx`. `RailRoomCore` ticks the ride and sends what is new (`news.ts`); the phone shows it 0.15 s later and marks its own touches at once.
- The kitchen (`/kitchen`): `src/kitchen/stove.ts` is a kitchen made of nothing but a list of timed acts, so the show at the end is the same list once more; `judge.ts` is the guest and
  where it went wrong, `cook.ts` a computer cook, `party.ts` who cooks where. `src/web/kitchen/Stage.tsx` is the finger and the clock, `scene.ts` finds by itself what has changed in a `Kitchen`.
  `KitchenRoomCore` has no beat: phones cook by themselves and send their acts, an alarm ends a step, and orders, guesses and others' acts are in no message before the show (tested).
  `KitchenApp.tsx` is the evening alone, `Room.tsx` and `online.ts` the one with friends, `cards.tsx` what both lay over the kitchen.
- `src/web/match`: `playback.ts` animates events *behind* the newest state. Moves are always made against the
  newest state, never the one on screen.
- When the server is in trouble: `limits.ts` limits new rooms from one address, `index.ts` answers 503 if objects fail, and
  `src/web/server.ts` asks `/api/status` to tell a spent limit from a lost network; `App` shows it over any game.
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
| The list of games | `src/shared/games.ts`; see "Adding a game" |
| The broken phone: rules, deck, times | `src/phone` (`deck.ts`, `rules.ts`) |
| The broken phone: any text | `src/web/phone/text.ts`, Ukrainian only |
| Submarines: roles by the size of the crew | `src/sub/crew.ts` and the design |
| Submarines: rules, costs | `src/sub/rules.ts`, then `npm run simulate:sub`, the texts `RULES` and the design |
| Submarines: any text | `src/web/sub/text.ts`, Ukrainian only |
| The bear: the parts of the road, surfaces, animals and what they do at the bell | `PLAN` in `src/bear/road.ts` (each ride has a road of its own, made of `Ride.seed`) and `thingX` in `ride.ts`; their looks in `src/web/bear/scene.ts` |
| The bear: the shape of each surface, mud (`sinkAt`), pits, puddles and stones | `SHAPES` and `make` in `src/bear/road.ts`; how the wheels take it is `under` and `step` in `ride.ts`, how it looks `src/web/bear/ground.ts` |
| The bear: who holds what, and changing places | `src/bear/parts.ts` |
| The bear: medals at the fair | `src/bear/medals.ts`, their names in `text.ts` |
| The bear: points, and when a ride ends | `src/bear/points.ts`; a fall with an empty rack is the last (`fall` in `ride.ts`) |
| The crowd: times, points, dance, false bell, habits | `src/crowd/fair.ts`; how guests behave is `think` there, how sharp the rivals are `NERVE` in `rival.ts`; then `npm run simulate:crowd` |
| The crowd: any text | `src/web/crowd/text.ts`, Ukrainian only |
| The railway: speed, trees, stones, rivers, visits of each leg, and the roads | `TOWNS` and `ROADS` in `src/rail/field.ts`, then `npm run simulate:rail` |
| The railway: points, medals | `src/rail/points.ts`, `medals.ts` |
| The railway: something old apps cannot show | raise `RAIL_VERSION` in `railProtocol.ts`; a room with an older app rides the short road |
| The railway: how much faster the train is with more players | `paceFor` in `src/rail/ride.ts`, then `npm run simulate:rail -- --players 4` |
| The railway: any text, and what the player is told when | `src/web/rail/text.ts`, `hint.ts` |
| The kitchen: dishes and foods, times | `src/kitchen/food.ts`, `party.ts`, then `npm run simulate:kitchen`: the order should come through to the last cook in 40–60% |
| The kitchen: running over, flaring up, wrapping | `src/kitchen/stove.ts` (`wait` goes from event to event); medals in `medals.ts` |
| The kitchen: something old apps cannot show | raise `KITCHEN_VERSION` in `kitchenProtocol.ts`; a room with an older app gets `OLD_DISHES` and `OLD_FOODS` |
| The kitchen: any text | `src/web/kitchen/text.ts`, Ukrainian only |
| The bear: any text | `src/web/bear/text.ts`, Ukrainian only |
| Friends and invitations | `src/server/People.ts`, `HubCore.ts`, for Head Bash `ArenaCore.ts`; client `src/web/friends.ts`, `/play/REF` in `src/web/screens/Play.tsx` |

## Adding a game

Agree a short design with the owner first. `HubCore` and `ArenaCore` are for two players; a game for more has
an entry in `PARTY_GAMES` and a room on `PartyCore` and `PartyRoomDO`. `People` (friends, blocks, permission to write) is shared: do not make a second one.

**Always:** an entry in `src/shared/games.ts` and a square cover in `public/covers`, in the look of the game. The screen `/games` itself is neutral
(the colours of the player's Telegram, `games.css`): keep it so. The bot's menu, the screen `/games` and the bot's
description follow from it. Add the game to the e2e, `README.md` and the bot's design. One invitation per friend at a time: a new one
in any game withdraws the others (`HubDO.makeInvite`, `makeArenaInvite` and `makePartyInvite`), so the new game joins that rule.

**A game in this repository** (preferred for new games: one address, one deployment, a friend is called without an extra "Грати"):

1. Rules in a folder of their own, pure and tested, as `src/engine`. Its room is a new Durable Object class: a binding and a new
   migration in `wrangler.jsonc`, a pure core and a thin shell, as `RoomCore` and `RoomDO`.
2. `/r/`, `/play/`, `/new`, `/queue`, `/bot`, `/rules` and a bare code in `startapp` belong to Conquest and are in links people have
   sent. The new game takes its own prefix for addresses and for `startapp`.
3. `HubCore` has the name of Conquest and its maps in the texts and in `RoomReport`: make them parameters, keep the stored keys.
4. `call.kind` is `page`: a page that invites and goes to the room, as `Play.tsx`. Load the game's code only when it is opened.

**A game of its own** (it exists already, or needs another technology), as Head Bash:

1. Its server offers the same API: `docs/integration/openapi.yaml` in `ShumykR/head-bash` (make a lobby, cancel it, read events), knows the
   numeric id of the bot to check launch data, opens a room from `?room=CODE` and from `startapp=l_CODE`, and asks for `requestWriteAccess`.
2. `arenaApi` and `ArenaCore` serve one game so far. For the second, give them the game, its address and key as parameters. Its stored
   keys and callbacks need prefixes of their own; leave `arena:`, `hb`, `hn:` and `hx:` to Head Bash, messages with them are in chats.
3. `call.kind` is `button`: handle its data in `bot.ts`. Add its key to `env.ts` and to the secrets file in `ci.yml`.
4. The owner: `/newapp` in @BotFather, and one new key in the secrets of both repositories.
5. Publish the game before the bot. After a change of the key the first run may fail with 401 while Cloudflare spreads it: run it again.

## Do not break

- The bot may write only to those who have played with the inviter and let it write. A failing hub, Telegram or
  Head Bash never touches a match.
- The server decides everything online: dice, deck, rules. The opponent's cards, seat tokens and Telegram ids
  never reach another player.
- `src/engine` and `src/bot` import nothing from web, server, DOM or Node. Randomness only through `Rng`.
- Rooms outlive deployments. New fields in `RoomData` or `GameState` must be optional, and an installed app may
  talk to a newer server. A new Durable Object class needs a new migration in `wrangler.jsonc`; never edit `v1`–`v8`.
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
- Names and photos come from Telegram and nobody chooses their own: the server takes both only from the signed launch data, never from the
  player (`shownProfile` in `shown.ts`), and photos are shown only inside Telegram. Outside it a player is a guest with a made-up name and drawing.
- `forget.ts` has cleared friends and rooms once, by the owner's wish; blocks and permissions to write stay.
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
Limits of the hosting (Cloudflare): a room that is awake costs 461 GB-s an hour, whoever is in it; the free plan gives 13,000 a day for all
games together. So a game with a clock of its own must stop it when nobody touches anything (`REST_MS` in `BearRoomCore`).
Known gaps: on the map of Ukraine the leader is hard to catch.
Rooms made inside Head Bash itself make no friends: its API reports only the lobbies of the bot.
Next, when the owner asks: statistics and ratings (the hub already knows the players). All games should share one domain, because Telegram
limits Mini App methods to the app's own domain.
