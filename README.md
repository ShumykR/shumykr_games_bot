# Conquest

Покрокова стратегія на двох для телефона й комп’ютера: захоплюйте мапу онлайн за посиланням або через
швидку гру, чи грайте з ботом без інтернету. Мапи: Україна, Європа, США, світ. Інтерфейс українською та
англійською. Гру можна встановити на головний екран як застосунок.

![Головний екран, партія та вибір мапи](docs/images/screens.png)

**Грати:** [у браузері](https://shumykr-games.headbash.workers.dev) або [у Telegram](https://t.me/shumykr_games_bot).

Правила є в самій грі (кнопка «?») і в [описі проєкту](docs/superpowers/specs/2026-12-23-conquest-online-design.md).

Для ШІ-агентів і розробників: [AGENTS.md](AGENTS.md) — будова коду, де що змінювати й чого не ламати.

## Запуск на своєму комп’ютері

Потрібен [Node.js](https://nodejs.org/) 22.

```sh
npm ci
npm run dev:server   # збирає гру й запускає все разом: http://127.0.0.1:8787
```

Для розробки зручніше два термінали: `npm run dev:server` (сервер) і `npm run dev` (інтерфейс, який
оновлюється на льоту; адресу покаже сама команда).

Обліковий запис Cloudflare для локального запуску не потрібен.

## Гра з телефона в тій самій мережі Wi-Fi

```sh
npm run build
npx wrangler dev --ip 0.0.0.0 --port 8787
```

Відкрийте на телефоні `http://IP-ВАШОГО-КОМП’ЮТЕРА:8787` (IP видно в налаштуваннях мережі, наприклад
`192.168.0.12`). Брандмауер може запитати дозвіл на з’єднання.

Без `https` браузер не дає встановити гру, грати без інтернету та відкрити системне меню «Поділитися».
Усе це працює після публікації.

## Тести

```sh
npm run typecheck
npm test            # модульні тести
npm run simulate    # баланс: бот грає сам із собою на всіх мапах
npm run e2e         # два «телефони» в Chromium грають один з одним, потім перевірка без мережі
```

Для `npm run e2e` потрібен глобально встановлений Playwright:
`npm install -g playwright && playwright install chromium`.

Ті самі перевірки запускає GitHub Actions ([.github/workflows/ci.yml](.github/workflows/ci.yml)).

## Будова

| Тека | Що там |
| --- | --- |
| `src/engine` | правила гри без мережі й графіки |
| `src/bot` | бот для гри без суперника |
| `src/maps` | готові мапи (JSON) |
| `src/server` | Cloudflare Worker: кімнати, черга швидкої гри (Durable Objects) і Telegram-бот |
| `src/web` | застосунок на React, переклади, service worker |
| `src/shared` | спільні типи протоколу та перевірка повідомлень |
| `public` | маніфест, іконки, картинка для попереднього перегляду посилання |
| `scripts` | збірка мап, іконок і службові скрипти |

Онлайн кубики, колоду та правила рахує сервер, тож суперник не бачить ваших карток.

### Мапи

`npm run build:maps` складає `src/maps/*.json` з відкритих даних Natural Earth. Готові файли зберігаються в
репозиторії, гра нічого не завантажує під час роботи. Подробиці та як додати мапу:
[scripts/maps/README.md](scripts/maps/README.md).

### Іконки

`node scripts/icons.mjs` малює PNG-іконки та картинку для посилань з `public/icons/icon.svg` і мапи України.

## Публікація

Кожна зміна в `main` після успішних перевірок сама публікується в Cloudflare, а бот отримує адресу гри
(завдання `deploy` у [ci.yml](.github/workflows/ci.yml)). Адреса буде в підсумку запуску на вкладці **Actions**.

Один раз додайте секрети репозиторію: **Settings → Secrets and variables → Actions**.

| Секрет | Звідки |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | Cloudflare → My Profile → API Tokens → шаблон **Edit Cloudflare Workers** |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare → Workers & Pages → Account ID |
| `TELEGRAM_BOT_TOKEN` | [@BotFather](https://t.me/BotFather) → `/newbot`. Без нього гра публікується без бота |

Встановлений застосунок отримує нову версію під час наступного запуску і не перезавантажується посеред партії.

Без GitHub: `npm ci`, `npx wrangler login`, `npm run deploy`. Для бота ще `npx wrangler secret put TELEGRAM_BOT_TOKEN`
і `TELEGRAM_BOT_TOKEN=… node scripts/telegram-setup.ts https://адреса-гри`.

### Telegram

Бот відповідає на `/start` кнопкою, яка відкриває гру; така сама кнопка є в меню чату. Щоб запрошення відкривали
гру одразу, а не через чат із ботом, увімкніть Main Mini App після першої публікації:
@BotFather → `/mybots` → ваш бот → **Bot Settings → Configure Mini App → Enable Mini App** → адреса гри.
Сервер помітить це сам протягом 10 хвилин.

Сервер перевіряє підпис Telegram і зберігає ID гравця разом із місцем у кімнаті. Суперник його не бачить.

**Обмеження безкоштовного плану.** Є добові ліміти на кількість запитів і роботу Durable Objects. Для гри з
друзями цього зазвичай достатньо, але після вичерпання ліміту онлайн не працюватиме до наступної доби.
Актуальні цифри: [Workers](https://developers.cloudflare.com/workers/platform/limits/),
[Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/).

**Увага:** створення кімнат поки не має обмеження частоти. Перш ніж роздавати адресу широкому колу людей,
додайте таке обмеження (наприклад, правилом rate limiting у Cloudflare), інакше сторонній скрипт може
витратити добовий ліміт.
