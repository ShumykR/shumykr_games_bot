import '@fontsource/rubik/cyrillic-500.css'
import '@fontsource/rubik/cyrillic-700.css'
import '@fontsource/rubik/cyrillic-900.css'
import '@fontsource/rubik/latin-500.css'
import '@fontsource/rubik/latin-700.css'
import '@fontsource/rubik/latin-900.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { lang } from './i18n'
import './theme.css'

document.documentElement.lang = lang
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Built app only: in development there is no worker to register. An update installs quietly and takes over
// at the next start, so nothing here reloads the page.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => {}))
}
