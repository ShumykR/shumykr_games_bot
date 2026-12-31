import type { Load } from '../../rail/ride'

/** The same pictures as over the carpet. */
export function Icon({ of }: { of: Load }) {
  return (
    <svg viewBox="-12 -12 24 24" aria-hidden="true" strokeWidth="2" strokeLinejoin="round" stroke="#3a2015">
      {of === 'wood' && (
        <>
          <rect x="-11" y="-6" width="22" height="12" rx="6" fill="#a8622f" />
          <ellipse cx="6.5" rx="3" ry="4" fill="#efcd96" stroke="none" />
        </>
      )}
      {of === 'iron' && <path d="M-10 6l4-12h12l4 12z" fill="#9fb0c0" />}
      {of === 'parcel' && (
        <>
          <rect x="-10" y="-8" width="20" height="17" rx="2" fill="#d9a15c" />
          <path d="M0-8v17M-10-1h20" stroke="#d2402f" strokeWidth="3" />
        </>
      )}
      {of === 'rail' && (
        <>
          <path d="M-10-7h20M-10 0h20M-10 7h20" stroke="#c98f4f" strokeWidth="4" />
          <path d="M-4.500-11v22M4.500-11v22" strokeWidth="2.500" />
        </>
      )}
    </svg>
  )
}
