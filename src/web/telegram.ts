/**
 * The game as a Telegram Mini App. Telegram opens the page with launch data in the address;
 * only then is its script loaded, so the game in a plain browser is untouched.
 */
import { nickFrom } from '../shared/nick'
import type { BotInfo } from '../shared/protocol'
import { read, write } from './storage'

interface WebApp {
  initData: string
  initDataUnsafe: { start_param?: string; user?: { first_name?: string; username?: string; photo_url?: string; allows_write_to_pm?: boolean } }
  platform: string
  isVersionAtLeast(version: string): boolean
  ready(): void
  expand(): void
  requestFullscreen(): void
  disableVerticalSwipes(): void
  enableClosingConfirmation(): void
  disableClosingConfirmation(): void
  setHeaderColor(color: string): void
  setBackgroundColor(color: string): void
  setBottomBarColor(color: string): void
  openTelegramLink(url: string): void
  requestWriteAccess(answer: (granted: boolean) => void): void
  HapticFeedback?: { impactOccurred(style: 'light' | 'heavy'): void }
  BackButton: { show(): void; hide(): void; onClick(run: () => void): void }
}

declare global {
  interface Window {
    Telegram?: { WebApp?: WebApp }
  }
}

const SDK = 'https://telegram.org/js/telegram-web-app.js?65'
const SDK_WAIT_MS = 6000
const FLAG = 'conquest.telegram'
const INK = '#2e2a2b'

let app: WebApp | null = null
let bot: BotInfo | null = null

export const inTelegram = () => app !== null
/** Signed by Telegram; the server learns from it who is playing. */
export const initData = () => app?.initData || undefined

export const telegramNick = () => nickFrom(app?.initDataUnsafe.user)
export const telegramPhoto = () => app?.initDataUnsafe.user?.photo_url || undefined

/**
 * Where a Mini App just opened should be, or null to stay: the room of `startapp` (`p_CODE` is the broken phone, `s_CODE` the submarines, `b_CODE` the bear, `c_CODE` the crowd, `k_CODE` the railway, `z_CODE` the kitchen),
 * else the list of games, when the address is the bare one that the Main Mini App has in @BotFather.
 */
export function launchPath(startParam: string | undefined, pathname: string): string | null {
  const room = /^(p_|s_|b_|c_|k_|z_)?([A-Za-z0-9]{1,16})$/.exec(startParam ?? '')
  if (room) return `${room[1] ? { p_: '/phone', s_: '/sub', b_: '/bear', c_: '/crowd', k_: '/rail', z_: '/kitchen' }[room[1]] : ''}/r/${room[2].toUpperCase()}`
  return pathname === '/' ? '/games' : null
}

/** An invitation that opens inside Telegram, or null if the plain link must do. */
export function telegramInvite(code: string, info: BotInfo | null = bot, prefix = ''): string | null {
  if (!info) return null
  // Without a Main Mini App, set up in @BotFather, Telegram ignores `startapp`: go through the chat with the bot.
  return `https://t.me/${info.username}?${info.mainApp ? 'startapp' : 'start'}=${prefix}${code}`
}

/** Telegram's own "send to a chat". */
export function shareInTelegram(url: string, text: string): void {
  app?.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`)
}

/** Opens another game of the bot, which has its own address: only Telegram can give it the player's launch data. `url` if the bot's name cannot be learned. */
export async function openMiniApp(name: string, url: string): Promise<void> {
  await loadBot()
  if (app && bot) app.openTelegramLink(`https://t.me/${bot.username}/${name}`)
  else location.assign(url)
}

/** A knock in the hand. An iPhone gives it to a page only through Telegram. */
export function tap(hard: boolean): void {
  if (app?.isVersionAtLeast('6.1') && app.HapticFeedback) app.HapticFeedback.impactOccurred(hard ? 'heavy' : 'light')
  else navigator.vibrate?.(hard ? 25 : 10)
}

/** Asks, once, to let the bot write to the player. */
export function askToWrite(granted: () => void): void {
  if (!app?.isVersionAtLeast('6.9') || app.initDataUnsafe.user?.allows_write_to_pm || read('askedToWrite')) return
  write('askedToWrite', '1')
  try {
    app.requestWriteAccess((yes) => yes && granted())
  } catch {
    // Another question of Telegram is on the screen.
  }
}

/** Asks again, when the player wants something that needs it. False if they refuse or Telegram cannot ask. */
export function requestWrite(): Promise<boolean> {
  return new Promise((resolve) => {
    if (!app?.isVersionAtLeast('6.9')) return resolve(false)
    try {
      app.requestWriteAccess(resolve)
    } catch {
      resolve(false)
    }
  })
}

/** Asks before the window is closed in the middle of a match. */
export function guardClosing(on: boolean): void {
  if (!app?.isVersionAtLeast('6.2')) return
  if (on) app.enableClosingConfirmation()
  else app.disableClosingConfirmation()
}

/** The bars of Telegram around the page: those of its own theme on the list of games, dark in a game. */
export function tintBars(neutral: boolean): void {
  if (!app) return
  try {
    if (app.isVersionAtLeast('6.9')) app.setHeaderColor(neutral ? 'bg_color' : INK)
    if (app.isVersionAtLeast('6.1')) app.setBackgroundColor(neutral ? 'bg_color' : INK)
    if (app.isVersionAtLeast('7.10')) app.setBottomBarColor(neutral ? 'bg_color' : INK)
  } catch {
    // Only colours.
  }
}

/** Telegram's back button, which is also the one of an Android phone: without it that closes the game. */
export function showBack(on: boolean): void {
  if (!app?.isVersionAtLeast('6.1')) return
  if (on) app.BackButton.show()
  else app.BackButton.hide()
}

function launched(): boolean {
  const now = /tgWebAppData=/.test(location.hash)
  try {
    // A reload inside the game has lost the address, but Telegram's script remembers the launch data.
    if (now) sessionStorage.setItem(FLAG, '1')
    return now || sessionStorage.getItem(FLAG) !== null
  } catch {
    return now
  }
}

function loadSdk(): Promise<void> {
  return new Promise((resolve) => {
    const script = document.createElement('script')
    script.src = SDK
    script.onload = script.onerror = () => resolve()
    document.head.append(script)
    setTimeout(resolve, SDK_WAIT_MS)
  })
}

/** Must finish before the first render. Never throws: at worst the game runs as in a browser. */
export async function startTelegram(onBack: () => void): Promise<void> {
  if (!launched()) return
  const fresh = location.hash.includes('tgWebAppData=')
  await loadSdk()
  const found = window.Telegram?.WebApp
  if (!found?.initData) return
  app = found
  document.documentElement.classList.add('telegram')
  try {
    app.ready()
    app.expand()
    if (app.isVersionAtLeast('6.1')) app.BackButton.onClick(onBack)
    if (app.isVersionAtLeast('7.7')) app.disableVerticalSwipes()
    // On a computer a window is better than the whole screen.
    if (app.isVersionAtLeast('8.0') && /^(android|ios)/.test(app.platform)) app.requestFullscreen()
  } catch {
    // An old client: the game stays playable in the plain window.
  }
  // Only when just opened: after a reload the player may be somewhere else.
  const path = fresh ? launchPath(app.initDataUnsafe.start_param, location.pathname) : null
  if (path) history.replaceState(null, '', path)
}

/** Learns the bot's name for invitations. */
export async function loadBot(): Promise<void> {
  if (!app || bot) return
  try {
    const response = await fetch('/api/telegram/bot')
    if (response.ok) bot = (await response.json()) as BotInfo
  } catch {
    // The plain link works too.
  }
}
