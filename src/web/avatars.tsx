import { useState, type ReactNode } from 'react'
import { inTelegram } from './telegram'

const INK = '#2e2a2b'

const eyes = (y = 19, dx = 6) => (
  <g fill={INK}>
    <circle cx={20 - dx} cy={y} r="2.4" />
    <circle cx={20 + dx} cy={y} r="2.4" />
  </g>
)
const smile = (y = 26) => <path d={`M15 ${y}q5 4 10 0`} fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" />
const head = (fill: string, r = 13, cy = 22) => <circle cx="20" cy={cy} r={r} fill={fill} stroke={INK} strokeWidth="2" />
const shape = (d: string, fill: string) => <path d={d} fill={fill} stroke={INK} strokeWidth="2" strokeLinejoin="round" />

/** Twelve original little characters: [background, drawing]. */
const AVATARS: [string, ReactNode][] = [
  // cat
  ['#7bd0c1', <>{shape('M8 18 9 6l9 7zM32 18 31 6l-9 7z', '#f39a4a')}{head('#f39a4a')}{eyes(20)}{shape('M18 24h4l-2 2.500z', '#e5716b')}{smile(27)}</>],
  // frog
  ['#ffd66b', <>{shape('M7 17a6 6 0 1 1 10-3h6a6 6 0 1 1 10 3z', '#7cc653')}{head('#7cc653', 13, 23)}{eyes(13, 8)}<path d="M11 24q9 9 18 0" fill="none" stroke={INK} strokeWidth="2.400" strokeLinecap="round" /></>],
  // robot
  ['#b7a5f0', <>{shape('M19 4h2v8h-2z', INK)}<circle cx="20" cy="5" r="2.500" fill="#ff5d52" stroke={INK} strokeWidth="1.500" />{shape('M8 12h24v22H8z', '#c9d3dc')}<g fill="#2aa7e1" stroke={INK} strokeWidth="1.800"><circle cx="15" cy="20" r="3.500" /><circle cx="25" cy="20" r="3.500" /></g>{shape('M13 27h14v3H13z', '#fff')}</>],
  // fox
  ['#8cc8ff', <>{shape('M7 20 6 6l11 8zM33 20 34 6l-11 8z', '#e8682c')}{shape('M20 36 6 20q3-10 14-10t14 10z', '#e8682c')}{shape('M20 36 9 24q7 0 11 6 4-6 11-6z', '#fff')}{eyes(21)}<circle cx="20" cy="33" r="2.500" fill={INK} /></>],
  // owl
  ['#f6a5b8', <>{shape('M8 10l8 4h8l8-4v18q-3 9-12 9T8 28z', '#a0714f')}<g fill="#fff" stroke={INK} strokeWidth="1.800"><circle cx="14.500" cy="20" r="6" /><circle cx="25.500" cy="20" r="6" /></g>{eyes(20, 5.500)}{shape('M17 26h6l-3 5z', '#ffb02e')}</>],
  // panda
  ['#9fdc8a', <><g fill={INK}><circle cx="10" cy="12" r="5.500" /><circle cx="30" cy="12" r="5.500" /></g>{head('#fff', 14)}<g fill={INK}><ellipse cx="14" cy="20" rx="4" ry="5" /><ellipse cx="26" cy="20" rx="4" ry="5" /></g><g fill="#fff"><circle cx="14.500" cy="20" r="1.700" /><circle cx="25.500" cy="20" r="1.700" /></g><ellipse cx="20" cy="26" rx="2.500" ry="1.800" fill={INK} />{smile(29)}</>],
  // knight
  ['#f4c95d', <>{shape('M20 3q10 1 8 9l-8-2z', '#e5322d')}{shape('M8 36V21q0-13 12-13t12 13v15z', '#c9d3dc')}{shape('M11 19h18v6H11z', INK)}<g fill="#fff"><circle cx="16" cy="22" r="1.600" /><circle cx="24" cy="22" r="1.600" /></g><path d="M20 26v9" stroke={INK} strokeWidth="2" /></>],
  // alien
  ['#5d6fc4', <>{shape('M20 36C8 30 5 20 8 14q4-8 12-8t12 8c3 6 0 16-12 22z', '#8ee6a0')}<g fill={INK}><ellipse cx="14" cy="20" rx="3.500" ry="5.500" transform="rotate(-35 14 20)" /><ellipse cx="26" cy="20" rx="3.500" ry="5.500" transform="rotate(35 26 20)" /></g>{smile(29)}</>],
  // penguin
  ['#aee1f5', <>{head('#39435c', 14)}{shape('M20 17q-4-6-8-2t0 13q4 7 8 7t8-7q4-9 0-13t-8 2z', '#fff')}{eyes(21, 5)}{shape('M16 25h8l-4 5z', '#ffb02e')}</>],
  // bear
  ['#ff9f7a', <><g fill="#8b5a3c" stroke={INK} strokeWidth="2"><circle cx="10" cy="12" r="5.500" /><circle cx="30" cy="12" r="5.500" /></g>{head('#8b5a3c', 14)}<ellipse cx="20" cy="27" rx="7" ry="5.500" fill="#e8c7a0" />{eyes(19)}<ellipse cx="20" cy="25" rx="2.800" ry="2" fill={INK} />{smile(28)}</>],
  // octopus
  ['#ffe3a3', <>{shape('M8 34q-3-2 0-5 2-2 1-9 1-12 11-12t11 12q-1 7 1 9 3 3 0 5-3 1-5-3-1 6-4 5t-3-5q0 4-3 5t-4-5q-2 4-5 3z', '#c46bd1')}{eyes(20, 5)}{smile(25)}</>],
  // ghost
  ['#62708c', <>{shape('M8 36V19q0-13 12-13t12 13v17l-4-4-4 4-4-4-4 4-4-4z', '#fff')}{eyes(19, 5)}<ellipse cx="20" cy="27" rx="3" ry="3.500" fill={INK} /></>],
]

/** `photo` is shown only inside Telegram: elsewhere nothing is loaded from other sites. */
export function Avatar({ index, photo, size = 40 }: { index: number; photo?: string; size?: number }) {
  const [broken, setBroken] = useState<string>()
  if (photo && photo !== broken && inTelegram()) {
    return <img className="avatar photo" src={photo} width={size} height={size} alt="" draggable={false} referrerPolicy="no-referrer" onError={() => setBroken(photo)} />
  }
  const [background, drawing] = AVATARS[index % AVATARS.length]
  return (
    <svg className="avatar" width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <rect width="40" height="40" rx="11" fill={background} />
      {drawing}
    </svg>
  )
}
