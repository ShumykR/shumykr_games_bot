/** Pictures for the notes, as if cut out of coloured paper. */
import type { Sign } from '../../kitchen/cook'

const P: Record<Sign, React.ReactNode> = {
  pot: <><path d="M6 13h20v9a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4z" fill="#27457f" /><path d="M3 15h3M26 15h3M5 11h22M13 7.500h6" stroke="#27457f" /></>,
  pan: <><circle cx="12" cy="19" r="9" fill="#5d4a50" /><circle cx="12" cy="19" r="5.500" fill="#fbf0de" /><path d="M19 13l9-8" stroke="#8b5130" strokeWidth="4" /></>,
  water: <path d="M16 3c5 7 8.500 11 8.500 16a8.500 8.500 0 0 1-17 0C7.500 14 11 10 16 3z" fill="#3f8fa8" />,
  fire: <><path d="M17 2c1 6 8 9 8 17a9 9 0 0 1-18 0c0-4 2-6 4-9 1 2 2 3 3 3 1-4 1-7 3-11z" fill="#dd5a24" /><path d="M16 15c1 3 4 4 4 7.500a4 4 0 0 1-8 0c0-3 3-4 4-7.500z" fill="#ffcf5a" /></>,
  salt: <><path d="M10 12h12l2 17H8z" fill="#fff" stroke="#27457f" /><path d="M10 11a6 6 0 0 1 12 0z" fill="#27457f" /><path d="M13 19h6M13 23h6" stroke="#27457f" /></>,
  sugar: <><path d="M5 14l11-5 11 5-11 5z" fill="#fff" stroke="#b3476a" /><path d="M5 14v9l11 5v-9zM27 14v9l-11 5v-9z" fill="#f7c9d2" stroke="#b3476a" /></>,
  knife: <><path d="M4 18L22 4c4 3 4 7 0 10L8 22z" fill="#b9c6cc" /><path d="M5 20l6 5" stroke="#4a2a20" strokeWidth="5" /></>,
  hurry: <><circle cx="16" cy="18" r="10" fill="#fff" stroke="#b3271e" /><path d="M16 12v6l4 3M13 4h6M16 4v4" stroke="#b3271e" /></>,
  dont: <><circle cx="16" cy="16" r="12" fill="#b3271e" /><path d="M9 16h14" stroke="#fff" strokeWidth="5" /></>,
  taste: <><ellipse cx="10" cy="10" rx="6" ry="7" fill="#a5683a" /><path d="M14 15l13 13" stroke="#a5683a" strokeWidth="4" /></>,
  ask: <><path d="M10 11a6 6 0 1 1 9 5c-2 1-3 2-3 5" stroke="#7c1230" strokeWidth="4" /><circle cx="16" cy="27" r="2.500" fill="#7c1230" /></>,
  sorry: <><circle cx="16" cy="16" r="12" fill="#f0b24a" /><path d="M11 13v1M21 13v1M11 23c2-4 8-4 10 0" stroke="#4a2338" /><path d="M23 15c2 3 3 4 3 5.500a2.500 2.500 0 0 1-5 0c0-1.500 1-2.500 2-5.500z" fill="#3f8fa8" /></>,
  good: <><circle cx="16" cy="16" r="12" fill="#6b8f47" /><path d="M10 16l5 5 8-9" stroke="#fff" strokeWidth="4" /></>,
}
export const Icon = ({ of }: { of: Sign }) => (
  <svg viewBox="0 0 32 32" fill="none" strokeWidth="2.500" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {P[of]}
  </svg>
)
export const Star = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 32 32" className={on ? 'on' : undefined} aria-hidden="true">
    <path d="M16 2l4.300 9 9.700 1.200-7.200 6.700 1.900 9.800L16 23.900l-8.700 4.800 1.900-9.800L2 12.200 11.700 11z" />
  </svg>
)
