/** The games of the hub, in the order the bot and the app show them. How to add one: "Adding a game" in AGENTS.md. */
export interface Game {
  id: string
  name: string
  emoji: string
  icon: string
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
  icon: '/icons/icon.svg',
  about: { uk: 'Покрокова стратегія: захоплюйте мапу кубиками й картками', en: 'Turn-based strategy: conquer the map with dice and cards' },
  home: { path: '/conquest' },
  call: { kind: 'page', friend: '/play/', stranger: '/new?mode=friend' },
}

export const HEAD_BASH: Game & { home: { url: string; app: string } } = {
  id: 'head-bash',
  name: 'Head Bash',
  emoji: '🚗',
  icon: '/icons/head-bash.png',
  about: { uk: 'Авто-сумо: вдарте суперника в голову', en: 'Car sumo: hit your opponent on the head' },
  home: { url: 'https://shumykr.github.io/head-bash/', app: 'arena' },
  call: { kind: 'button', friend: 'hb:', stranger: 'hbnew' },
}

export const PHONE: Game & { home: { path: string } } = {
  id: 'phone',
  name: 'Зламаний телефон',
  emoji: '📞',
  icon: '/icons/phone.svg',
  about: { uk: 'Малюйте фрази друзів і вгадуйте, що вийшло', en: 'Draw and guess with friends (in Ukrainian)' },
  home: { path: '/phone' },
  call: { kind: 'page', friend: '/phone/play/', stranger: '/phone' },
}

export const SUB: Game & { home: { path: string } } = {
  id: 'sub',
  name: 'Тихий хід',
  emoji: '⚓',
  icon: '/icons/sub.svg',
  about: { uk: 'Два підводні човни полюють один на одного наосліп', en: 'Two submarines hunt each other blind (in Ukrainian)' },
  home: { path: '/sub' },
  call: { kind: 'page', friend: '/sub/play/', stranger: '/sub' },
}

export const GAMES: Game[] = [CONQUEST, HEAD_BASH, PHONE, SUB]
