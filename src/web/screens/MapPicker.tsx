import { useState } from 'react'
import type { MapId } from '../../engine/types'
import { getMap, MAP_IDS } from '../../maps'
import { t, territoriesText, tx } from '../i18n'
import { navigate, type PickMode } from '../router'
import { rememberRoom } from '../storage'
import { useOnline } from '../useOnline'
import { MapPreview } from './MapPreview'
import { Offline, Screen } from './Screen'

async function createRoom(mapId: MapId): Promise<string> {
  const response = await fetch('/api/rooms', { method: 'POST', body: JSON.stringify({ mapId }) })
  if (!response.ok) throw new Error(`rooms: ${response.status}`)
  return ((await response.json()) as { code: string }).code
}

export function MapPicker({ mode }: { mode: PickMode }) {
  const [creating, setCreating] = useState(false)
  const [failed, setFailed] = useState(false)
  const online = useOnline()

  const pick = async (id: MapId | 'any') => {
    if (mode === 'quick') return navigate(`/queue?map=${id}`)
    if (mode === 'bot') return navigate(`/bot?map=${id}`)
    setCreating(true)
    setFailed(false)
    try {
      const code = await createRoom(id as MapId)
      rememberRoom(code)
      navigate(`/r/${code}`)
    } catch {
      setCreating(false)
      setFailed(true)
    }
  }

  if (!online && mode !== 'bot') return <Offline />
  return (
    <Screen title={t('chooseMap')} testid="map-picker">
      {failed && <p className="warning">{t('createFailed')}</p>}
      <div className="map-cards">
        {mode === 'quick' && (
          <button type="button" className="map-card any" data-map="any" onClick={() => pick('any')}>
            <svg className="map-preview" viewBox="0 0 120 80" aria-hidden="true">
              <g transform="rotate(-9 60 40)" stroke="#2e2a2b" strokeWidth="4" strokeLinejoin="round">
                <rect x="24" y="14" width="48" height="52" rx="9" fill="#4c7dff" />
                <rect x="50" y="18" width="48" height="52" rx="9" fill="#e5322d" transform="rotate(16 74 44)" />
              </g>
              <text x="62" y="56" className="any-mark">
                ?
              </text>
            </svg>
            <strong>{t('anyMap')}</strong>
            <small>{t('anyMapInfo')}</small>
          </button>
        )}
        {MAP_IDS.map((id) => (
          <button key={id} type="button" className="map-card" data-map={id} disabled={creating} onClick={() => pick(id)}>
            <MapPreview id={id} />
            <strong>{tx(getMap(id).name)}</strong>
            <small>{territoriesText(getMap(id).territories.length)}</small>
          </button>
        ))}
      </div>
    </Screen>
  )
}
