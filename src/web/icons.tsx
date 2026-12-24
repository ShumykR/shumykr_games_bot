import type { ReactNode } from 'react'
import type { CardType } from '../engine/types'

function Svg({ children, size = 20 }: { children: ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      {children}
    </svg>
  )
}

const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 2.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

export const FlagIcon = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <path d="M5 2a1.5 1.5 0 0 1 1.5 1.5V4H19l-3 4.5 3 4.5H6.500v8a1.5 1.5 0 0 1-3 0V3.500A1.500 1.500 0 0 1 5 2z" />
  </Svg>
)

export const TroopIcon = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <circle cx="12" cy="7" r="5" />
    <path d="M2.500 22c0-6 4-9.500 9.500-9.500s9.500 3.500 9.500 9.500z" />
  </Svg>
)

export const OverviewIcon = () => (
  <Svg size={24}>
    <path {...line} d="M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5" />
    <circle cx="12" cy="12" r="3.500" />
  </Svg>
)

export const HomeIcon = () => (
  <Svg size={24}>
    <path d="m12 2 2.900 6.300 6.900.800-5.100 4.700 1.400 6.800L12 17.200l-6.100 3.400 1.400-6.800L2.200 9.100l6.900-.800z" />
  </Svg>
)

export const MinusIcon = () => (
  <Svg>
    <path {...line} strokeWidth={4} d="M5 12h14" />
  </Svg>
)

export const PlusIcon = () => (
  <Svg>
    <path {...line} strokeWidth={4} d="M5 12h14M12 5v14" />
  </Svg>
)

const CARD_PATHS: Record<CardType, ReactNode> = {
  assault: <path d="M14 2 4 14h6l-2 8 12-13h-7z" />,
  airborne: (
    <>
      <path d="M2 11a10 9 0 0 1 20 0c-2.500-2-4.500-2-6.500 0-2-2-5-2-7 0-2-2-4-2-6.500 0z" />
      <path {...line} strokeWidth={1.8} d="m3 12 8 8M21 12l-8 8M12 11v8" />
      <circle cx="12" cy="20.500" r="2.500" />
    </>
  ),
  fortify: <path d="M12 2 3.500 5v7c0 5 3.500 8.500 8.500 10 5-1.500 8.500-5 8.500-10V5z" />,
  sabotage: (
    <>
      <circle cx="10" cy="14.500" r="7.500" />
      <path {...line} d="m15 9 3-3m1.500-3.500v.5M21.500 6h.5" />
    </>
  ),
  mobilize: <path {...line} strokeWidth={3.400} d="m5 12 7-7 7 7M5 20l7-7 7 7" />,
  retreat: <path {...line} strokeWidth={3.200} d="M9 4 4 9l5 5M4 9h10a6 6 0 0 1 0 12h-3" />,
}

export const CardIcon = ({ card, size }: { card: CardType; size?: number }) => <Svg size={size}>{CARD_PATHS[card]}</Svg>

export const BackIcon = () => (
  <Svg size={24}>
    <path {...line} strokeWidth={3.5} d="M14 5 7 12l7 7" />
  </Svg>
)

export const MenuIcon = () => (
  <Svg size={24}>
    <path {...line} strokeWidth={3.5} d="M5 6h14M5 12h14M5 18h14" />
  </Svg>
)

export const SmileIcon = () => (
  <Svg size={28}>
    <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeWidth="2.6" />
    <circle cx="8.7" cy="9.5" r="1.6" />
    <circle cx="15.3" cy="9.5" r="1.6" />
    <path {...line} strokeWidth={2.4} d="M8 14.5q4 4 8 0" />
  </Svg>
)

export const ShareIcon = () => (
  <Svg size={22}>
    <path {...line} d="M12 15V4m-4 4 4-4 4 4M6 12H5v8h14v-8h-1" />
  </Svg>
)

export const RegionsIcon = () => (
  <Svg size={24}>
    <path {...line} strokeWidth={2.2} d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15" />
  </Svg>
)

export const CloseIcon = () => (
  <Svg size={20}>
    <path {...line} strokeWidth={3.5} d="M6 6l12 12M18 6 6 18" />
  </Svg>
)

export const HelpIcon = () => (
  <Svg size={24}>
    <path {...line} strokeWidth={3} d="M8.500 8.500a3.500 3.500 0 1 1 5 3.200c-1.100.6-1.500 1.200-1.500 2.800" />
    <circle cx="12" cy="19" r="1.900" />
  </Svg>
)

export const CardsIcon = () => (
  <Svg size={24}>
    <rect x="3" y="6" width="11" height="15" rx="2.500" transform="rotate(-10 8 13)" fill="none" stroke="currentColor" strokeWidth="2.2" />
    <rect x="10" y="4" width="11" height="15" rx="2.500" transform="rotate(8 15 11)" stroke="currentColor" strokeWidth="1" />
  </Svg>
)

export const GamesIcon = () => (
  <Svg size={24}>
    <rect x="3" y="3" width="8" height="8" rx="2" />
    <rect x="13" y="3" width="8" height="8" rx="2" />
    <rect x="3" y="13" width="8" height="8" rx="2" />
    <rect x="13" y="13" width="8" height="8" rx="2" />
  </Svg>
)
