/** The small match menu: resign or leave, each confirmed. */
import { useState } from 'react'
import { t } from '../i18n'
import { BackIcon, MenuIcon } from '../icons'
import { RulesContent } from '../screens/Rules'

interface Props {
  online: boolean
  over: boolean
  resign: () => void
  leave: () => void
}

export function Menu({ online, over, resign, leave }: Props) {
  const [step, setStep] = useState<'closed' | 'open' | 'resign' | 'leave' | 'rules'>('closed')
  const close = () => setStep('closed')
  return (
    <>
      <button type="button" className="round-button menu-button" aria-label={t('menu')} onClick={() => setStep('open')}>
        <MenuIcon />
      </button>
      {step === 'rules' && (
        <div className="overlay rules-overlay" role="dialog" aria-modal="true" aria-label={t('howToPlay')}>
          <header className="screen-bar">
            <button type="button" className="round-button bar-button" aria-label={t('back')} onClick={close}>
              <BackIcon />
            </button>
            <h1>{t('howToPlay')}</h1>
          </header>
          <div className="screen-body">
            <div className="screen-column">
              <RulesContent />
            </div>
          </div>
        </div>
      )}
      {step !== 'closed' && step !== 'rules' && !over && (
        <div className="overlay menu-overlay" role="dialog" aria-modal="true" aria-label={t('menu')} onClick={(e) => e.target === e.currentTarget && close()}>
          <div className="panel">
            {step === 'open' ? (
              <>
                <button type="button" className="primary" onClick={close}>
                  {t('keepPlaying')}
                </button>
                <button type="button" className="secondary" data-testid="menu-rules" onClick={() => setStep('rules')}>
                  {t('howToPlay')}
                </button>
                <button type="button" className="secondary" data-testid="menu-resign" onClick={() => setStep('resign')}>
                  {t('resign')}
                </button>
                <button type="button" className="secondary" data-testid="menu-leave" onClick={() => setStep('leave')}>
                  {t('leaveMatch')}
                </button>
              </>
            ) : (
              <>
                <p>{t(step === 'resign' ? 'resignConfirm' : online ? 'leaveOnline' : 'leaveBot')}</p>
                <button
                  type="button"
                  className="secondary danger"
                  data-testid="menu-confirm"
                  onClick={() => {
                    close()
                    if (step === 'resign') resign()
                    else leave()
                  }}
                >
                  {t(step === 'resign' ? 'yesResign' : 'yesLeave')}
                </button>
                <button type="button" className="primary" onClick={close}>
                  {t('keepPlaying')}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  )
}
