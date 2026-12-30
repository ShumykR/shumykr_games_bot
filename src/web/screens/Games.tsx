/**
 * /games: every game of the hub. Telegram opens here; in a browser it is one tap from the home screen of Conquest.
 * The page belongs to no game: it takes the colours of the player's Telegram, and only the covers are colourful.
 */
import { useEffect, type MouseEvent } from 'react'
import { GAMES, type Game } from '../../shared/games'
import { lang, playersText, switchLang, t } from '../i18n'
import { navigate } from '../router'
import { inTelegram, loadBot, openMiniApp } from '../telegram'
import './games.css'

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
        <h1>{t('gamesTitle')}</h1>
        <button type="button" className="games-lang" aria-label={t('switchLang')} onClick={switchLang}>
          {t('otherLang')}
        </button>
      </header>
      <nav className="games-list" aria-label={t('games')}>
        {GAMES.map((game) => (
          <a key={game.id} className="game-card" href={address(game)} data-game={game.id} onClick={(e) => open(e, game)}>
            <img className={game.pixels ? 'pixels' : undefined} src={game.cover} alt="" width="200" height="200" />
            <strong>{game.name}</strong>
            <small>{playersText(...game.players)}</small>
            <span>{game.about[lang]}</span>
          </a>
        ))}
      </nav>
    </main>
  )
}
