/** The frame of every screen outside a match: a dark bar, the content, and actions under the thumb. */
import type { ReactNode } from 'react'
import { t } from '../i18n'
import { BackIcon } from '../icons'
import { navigate } from '../router'

interface Props {
  title?: string
  onBack?: () => void
  footer?: ReactNode
  children: ReactNode
  testid?: string
}

export const goHome = () => navigate('/')

export function Screen({ title, onBack = goHome, footer, children, testid }: Props) {
  return (
    <main className="screen" data-testid={testid}>
      <header className="screen-bar">
        <button type="button" className="round-button bar-button" aria-label={t('back')} onClick={onBack}>
          <BackIcon />
        </button>
        {title && <h1>{title}</h1>}
      </header>
      <div className="screen-body">
        <div className="screen-column">{children}</div>
      </div>
      {footer && <footer className="screen-footer">{footer}</footer>}
    </main>
  )
}

export const Dots = () => (
  <span className="dots" aria-hidden="true">
    <i />
    <i />
    <i />
  </span>
)

/** A screen that only has something to say, and at most one way forward besides home. */
export function Notice({ title, text, action, testid }: { title: string; text: string; action?: { label: string; run: () => void }; testid: string }) {
  return (
    <Screen
      testid={testid}
      footer={
        <>
          {action && (
            <button type="button" className="primary" onClick={action.run}>
              {action.label}
            </button>
          )}
          <button type="button" className={action ? 'secondary' : 'primary'} onClick={goHome}>
            {t('home')}
          </button>
        </>
      }
    >
      <div className="notice">
        <svg width="112" height="112" viewBox="0 0 112 112" aria-hidden="true">
          <circle cx="56" cy="56" r="50" className="notice-sea" />
          <path d="M24 62 34 40l20 4 14-10 20 18-8 22-22-4-18 10z" fill="#bdb5ab" stroke="#2e2a2b" strokeWidth="4" strokeLinejoin="round" />
          <path d="M56 56V20l24 9-24 10" fill="#e5322d" stroke="#2e2a2b" strokeWidth="4" strokeLinejoin="round" />
        </svg>
        <h2>{title}</h2>
        <p>{text}</p>
      </div>
    </Screen>
  )
}

/** For the screens that cannot work without the network. */
export const Offline = () => (
  <Notice testid="offline" title={t('offlineTitle')} text={t('offlineText')} action={{ label: t('playBot'), run: () => navigate('/new?mode=bot') }} />
)
