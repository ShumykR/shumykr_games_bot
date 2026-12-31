/** The games of the hub, in the order the bot and the app show them. How to add one: "Adding a game" in AGENTS.md. */
export interface Game {
  id: string
  name: string
  emoji: string
  /** The square picture on the screen of all games, in the look of the game itself. */
  cover: string
  pixels?: true // pixel art: enlarged without blur
  players: [number, number]
  about: { uk: string; en: string }
  /** `path`: a game of this app. `url`: a game of its own, and `app`: the short name of its Mini App in @BotFather. */
  home: { path: string } | { url: string; app: string }
  /** What calls a friend: a page of this app, or the data of a button the bot answers. `friend` is followed by the friend's `ref`. */
  call: { kind: 'page' | 'button'; friend: string; stranger: string }
}

export const CONQUEST: Game & { home: { path: string } } = {
  id: 'conquest',
  name: 'Conquest',
  emoji: '🗺️',
  cover: '/covers/conquest.svg',
  players: [2, 2],
  about: { uk: 'Покрокова стратегія: захоплюйте мапу кубиками й картками', en: 'Turn-based strategy: conquer the map with dice and cards' },
  home: { path: '/conquest' },
  call: { kind: 'page', friend: '/play/', stranger: '/new?mode=friend' },
}

export const HEAD_BASH: Game & { home: { url: string; app: string } } = {
  id: 'head-bash',
  name: 'Head Bash',
  emoji: '🚗',
  cover: '/icons/head-bash.png',
  pixels: true,
  players: [2, 2],
  about: { uk: 'Авто-сумо: вдарте суперника в голову', en: 'Car sumo: hit your opponent on the head' },
  home: { url: 'https://shumykr.github.io/head-bash/', app: 'arena' },
  call: { kind: 'button', friend: 'hb:', stranger: 'hbnew' },
}

export const PHONE: Game & { home: { path: string } } = {
  id: 'phone',
  name: 'Зламаний телефон',
  emoji: '📞',
  cover: '/covers/phone.svg',
  players: [2, 8],
  about: { uk: 'Малюйте фрази й вгадуйте, що вийшло', en: 'Draw and guess with friends (in Ukrainian)' },
  home: { path: '/phone' },
  call: { kind: 'page', friend: '/phone/play/', stranger: '/phone' },
}

export const SUB: Game & { home: { path: string } } = {
  id: 'sub',
  name: 'Тихий хід',
  emoji: '⚓',
  cover: '/covers/sub.webp',
  players: [2, 8],
  about: { uk: 'Два підводні човни полюють наосліп', en: 'Two submarines hunt each other blind (in Ukrainian)' },
  home: { path: '/sub' },
  call: { kind: 'page', friend: '/sub/play/', stranger: '/sub' },
}

export const BEAR: Game & { home: { path: string } } = {
  id: 'bear',
  name: 'Ведмідь на велосипеді',
  emoji: '🐻',
  cover: '/covers/bear.webp',
  players: [1, 5],
  about: { uk: 'Один ведмідь на всіх: кожен крутить свою лапу', en: 'One bear on a bicycle, a limb for each friend (in Ukrainian)' },
  home: { path: '/bear' },
  call: { kind: 'page', friend: '/bear/play/', stranger: '/bear' },
}

export const CROWD: Game & { home: { path: string } } = {
  id: 'crowd',
  name: 'Натовп на ярмарку',
  emoji: '🎪',
  cover: '/covers/crowd.webp',
  players: [1, 10],
  about: { uk: 'Сховайтеся серед сорока гостей і викрийте друзів', en: 'Hide among forty guests and expose your friends (in Ukrainian)' },
  home: { path: '/crowd' },
  call: { kind: 'page', friend: '/crowd/play/', stranger: '/crowd' },
}

export const RAIL: Game & { home: { path: string } } = {
  id: 'rail',
  name: 'Колія',
  emoji: '🚂',
  cover: '/covers/rail.webp',
  players: [1, 6],
  about: { uk: 'Потяг уже їде: разом кладіть рейки перед ним', en: 'The train is coming: lay the rails together (in Ukrainian)' },
  home: { path: '/rail' },
  call: { kind: 'page', friend: '/rail/play/', stranger: '/rail' },
}

export const KITCHEN: Game & { home: { path: string } } = {
  id: 'kitchen',
  name: 'Зламана кухня',
  emoji: '🍲',
  cover: '/covers/kitchen.webp',
  players: [1, 8],
  about: { uk: 'Доготуйте чужу страву, не знаючи, що це', en: 'Finish a dish somebody else began, not knowing what it is (in Ukrainian)' },
  home: { path: '/kitchen' },
  call: { kind: 'page', friend: '/kitchen/play/', stranger: '/kitchen' },
}

export const GAMES: Game[] = [CONQUEST, HEAD_BASH, PHONE, SUB, BEAR, CROWD, RAIL, KITCHEN]

/** What the bot says about itself, in the 120 and 512 characters Telegram gives it. The names of all games no longer fit into the first. */
export const SHORT_ABOUT = `${GAMES.map((g) => g.emoji).join('')} Ігри з друзями просто в Telegram: покличте їх і грайте. Або самі, проти комп’ютера.`
export const ABOUT = `Ігри з друзями:\n\n${GAMES.map((g) => `${g.emoji} ${g.name} — ${g.about.uk}`).join('\n')}`
