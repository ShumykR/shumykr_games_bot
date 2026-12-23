import type { PlayerId } from '../../engine/types'
import { INK } from './colors'

interface Props {
  owner: PlayerId | null
  /** Null draws a bare marker, as for units on the march. */
  units: number | null
  cap: number
  capital: boolean
  fortified: boolean
  added: number
}

// Darker than the land, so that the white count keeps a contrast of at least 4.5:1.
const FILL = { 0: '#2f5fe0', 1: '#c4201c', null: '#756d64' }

/** Shape tells the owner apart without colour: circle, rounded square, hexagon for neutral. */
function Body({ owner, fill, stroke, width, dy = 0 }: { owner: PlayerId | null; fill: string; stroke: string; width: number; dy?: number }) {
  const props = { fill, stroke, strokeWidth: width, strokeLinejoin: 'round' as const }
  if (owner === 0) return <circle cy={dy} r="18.5" {...props} />
  if (owner === 1) return <rect x="-17.5" y={-17.5 + dy} width="35" height="35" rx="8" {...props} />
  return <path transform={`translate(0 ${dy})`} d="M-10 -17H10L20 0 10 17H-10L-20 0Z" {...props} />
}

/** Drawn in screen pixels around the origin; the map scales it to stay readable. */
export function Counter({ owner, units, cap, capital, fortified, added }: Props) {
  const fill = FILL[`${owner}`]
  return (
    <>
      <Body owner={owner} fill="rgb(0 0 0 / .35)" stroke="none" width={0} dy={3.5} />
      {fortified && <Body owner={owner} fill="none" stroke="#7be0ff" width={13} />}
      <Body owner={owner} fill={fill} stroke={INK} width={5} />
      <Body owner={owner} fill={fill} stroke="#fff" width={1.8} />
      {units !== null && (
        <>
          <text className="counter-text full" y="0.5">
            {units + added}/{cap}
          </text>
          <text className="counter-text short" y="1">
            {units + added}
          </text>
        </>
      )}
      {capital && (
        <g transform="translate(15 -15)">
          <circle r="9" fill={INK} />
          <path d="m0-7 2 4.400 4.800.600-3.500 3.300.900 4.700L0 3.700l-4.200 2.300.900-4.700-3.500-3.300 4.800-.600z" fill="#ffe14d" />
        </g>
      )}
      {fortified && (
        <g className="shield" transform="translate(-16 -15) scale(1.2)">
          <path d="M0-12-11-8v8c0 7 4 11 11 14 7-3 11-7 11-14v-8z" fill="#7be0ff" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
          <path d="M0-7v15" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
        </g>
      )}
      {added > 0 && (
        <g transform="translate(15 15)">
          <rect x="-11" y="-8.500" width="22" height="17" rx="8.500" fill="#2f9e44" stroke="#fff" strokeWidth="1.500" />
          <text className="added-text" y="0.500">+{added}</text>
        </g>
      )}
    </>
  )
}
