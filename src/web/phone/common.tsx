/** Small pieces every screen of the game uses. */
import type { ReactNode } from 'react'
import { Screen } from '../screens/Screen'
import { navigate } from '../router'
import { T } from './text'

export const toGames = () => navigate('/games')

export function PhoneNotice({ title, text, action, testid }: { title: string; text: ReactNode; action?: { label: string; run: () => void }; testid: string }) {
  return (
    <Screen
      testid={testid}
      onBack={toGames}
      footer={
        <>
          {action && (
            <button type="button" className="primary" onClick={action.run}>
              {action.label}
            </button>
          )}
          <button type="button" className={action ? 'secondary' : 'primary'} onClick={toGames}>
            {T.home}
          </button>
        </>
      }
    >
      <div className="notice">
        <img src="/icons/phone.svg" alt="" width="112" height="112" />
        <h2>{title}</h2>
        <p>{text}</p>
      </div>
    </Screen>
  )
}
