/** /games: every game of the hub. Telegram opens here; in a browser it is one tap from the home screen of Conquest. */
import { useEffect, type MouseEvent } from 'react'
import { GAMES, type Game } from '../../shared/games'
import { lang, switchLang, t } from '../i18n'
import { navigate } from '../router'
import { inTelegram, loadBot, openMiniApp } from '../telegram'

const address = ({ home }: Game) => ('path' in home ? home.path : home.url)

function open(event: MouseEvent, { home }: Game) {
  if ('path' in home) navigate(home.path)
  else if (inTelegram()) void openMiniApp(home.app, home.url)
  else return // The link itself leads there.
  event.preventDefault()
}

export function Games() {
  useEffect(() => void loadBot(), [])
  return (
    <main className="games" data-testid="games">
      <header className="games-top">
        <h1>{t('games')}</h1>
        <button type="button" className="round-button lang-button" aria-label={t('switchLang')} onClick={switchLang}>
          {t('otherLang')}
        </button>
      </header>
      <nav className="games-list" aria-label={t('games')}>
        {GAMES.map((game) => (
          <a key={game.id} className="game-card" href={address(game)} data-game={game.id} onClick={(e) => open(e, game)}>
            <img src={game.icon} alt="" width="84" height="84" />
            <span>
              <strong>{game.name}</strong>
              <span>{game.about[lang]}</span>
            </span>
          </a>
        ))}
      </nav>
    </main>
  )
}
