/** The six reactions: original little faces, and two word bubbles. */
import { useState, type ReactNode } from 'react'
import type { Emote } from '../../shared/protocol'
import { t, type TextKey } from '../i18n'
import { SmileIcon } from '../icons'

const INK = '#2e2a2b'
const EMOTES: Emote[] = ['hi', 'gg', 'wow', 'think', 'laugh', 'cry']
const LABELS: Record<Emote, TextKey> = { hi: 'emoteHi', gg: 'emoteGg', wow: 'emoteWow', think: 'emoteThink', laugh: 'emoteLaugh', cry: 'emoteCry' }

const stroke = { fill: 'none', stroke: INK, strokeWidth: 2.6, strokeLinecap: 'round' } as const

const FACES: Record<Exclude<Emote, 'hi' | 'gg'>, ReactNode> = {
  wow: (
    <>
      <path {...stroke} d="M10 11q3-3 7-1M23 10q4-2 7 1" />
      <circle cx="14" cy="18" r="3" fill={INK} />
      <circle cx="26" cy="18" r="3" fill={INK} />
      <ellipse cx="20" cy="29" rx="4.5" ry="6" fill={INK} />
    </>
  ),
  think: (
    <>
      <path {...stroke} d="M10 14h8M23 12q4-3 7 0" />
      <circle cx="15" cy="19" r="2.6" fill={INK} />
      <circle cx="27" cy="18" r="2.6" fill={INK} />
      <path {...stroke} d="M16 29q5-2 9-1" />
      <path d="M8 38q0-7 7-7h6q3 0 2 3t-5 2l-1 4z" fill="#ff9f7a" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
    </>
  ),
  laugh: (
    <>
      <path {...stroke} d="M9 17q4-5 9 0M22 17q4-5 9 0" />
      <path d="M9 23h22q-2 12-11 12T9 23z" fill={INK} stroke={INK} strokeWidth="2" strokeLinejoin="round" />
      <path d="M14 32q6-5 12 0-6 4-12 0z" fill="#ff5d52" />
    </>
  ),
  cry: (
    <>
      <path {...stroke} d="M10 16l8-3M30 16l-8-3" />
      <circle cx="14" cy="20" r="2.6" fill={INK} />
      <circle cx="26" cy="20" r="2.6" fill={INK} />
      <path {...stroke} d="M14 32q6-6 12 0" />
      <path d="M13 24q-6 8 0 10t0-10zM27 24q-6 8 0 10t0-10z" fill="#4cc3ff" stroke={INK} strokeWidth="1.5" />
    </>
  ),
}

export function EmoteArt({ emote, size = 40 }: { emote: Emote; size?: number }) {
  if (emote === 'hi' || emote === 'gg') {
    return (
      <span className="emote-word" style={{ fontSize: size * 0.36 }}>
        {t(LABELS[emote])}
      </span>
    )
  }
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="18" fill="#ffd84d" stroke={INK} strokeWidth="2.6" />
      {FACES[emote]}
    </svg>
  )
}

export function EmotePicker({ send }: { send: (e: Emote) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      {open && (
        <div className="emote-picker">
          {EMOTES.map((emote) => (
            <button
              key={emote}
              type="button"
              data-emote={emote}
              aria-label={t(LABELS[emote])}
              onClick={() => {
                setOpen(false)
                send(emote)
              }}
            >
              <EmoteArt emote={emote} />
            </button>
          ))}
        </div>
      )}
      <button type="button" className="round-button emote-button" aria-label={t('emotes')} aria-expanded={open} onClick={() => setOpen(!open)}>
        <SmileIcon />
      </button>
    </>
  )
}
