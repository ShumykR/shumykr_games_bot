/** Forwarding a funny round: the chain on the screen, and after the last one any of those shown before. */
import { useEffect, useRef, useState } from 'react'
import type { Entry } from '../../phone/types'
import { chainPicture } from './album'
import { deliver, type Delivery } from './deliver'
import { T } from './text'

export function Export({ current, others, nicks }: { current: Entry[]; others: { number: number; entries: Entry[] }[]; nicks: string[] }) {
  const [busy, setBusy] = useState(false)
  const [news, setNews] = useState<Delivery | null>(null)
  const said = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    said.current?.scrollIntoView({ block: 'nearest' })
  }, [news])
  const send = (entries: Entry[]) => {
    setBusy(true)
    setNews(null)
    chainPicture(entries, nicks)
      .then(deliver)
      .catch(() => 'failed' as const)
      .then((result) => {
        setNews(result)
        setBusy(false)
      })
  }
  return (
    <div className="phone-export">
      <button type="button" className="secondary" data-testid="phone-export" disabled={busy} onClick={() => send(current)}>
        {T.forward}
      </button>
      {others.length > 0 && (
        <div className="phone-export-others">
          <span>{T.forwardOther}</span>
          {others.map((c) => (
            <button key={c.number} type="button" className="secondary" disabled={busy} aria-label={`${T.forward} ${c.number}`} onClick={() => send(c.entries)}>
              {c.number}
            </button>
          ))}
        </div>
      )}
      {news && news !== 'cancelled' && news !== 'shared' && (
        <p ref={said} className="call-news" role="status" data-testid="export-news">
          {T.forwarded[news]}
        </p>
      )}
    </div>
  )
}
