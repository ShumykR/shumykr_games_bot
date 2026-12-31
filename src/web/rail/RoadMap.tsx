import { ROADS, type TownId } from '../../rail/field'
import { T } from './text'

type Place = TownId | 'lviv'
/** As on the map of Ukraine, a little closer together. `below`: where the name goes. */
const PLACES: Record<Place, [x: number, y: number, below?: true]> = { lviv: [20, 50], rivne: [66, 22], ternopil: [58, 72, true], zhytomyr: [128, 28], vinnytsia: [118, 78, true], kyiv: [178, 40] }

/** The way so far, and where one can go from here. */
export function RoadMap({ towns, done, open = [] }: { towns: readonly TownId[]; /** So many of them have been reached. */ done: number; open?: readonly TownId[] }) {
  const way: Place[] = ['lviv', ...towns.slice(0, done)]
  const here = way[way.length - 1]
  const passed = (a: Place, b: Place) => way.some((p, i) => p === a && way[i + 1] === b)
  return (
    <svg className="rail-map" viewBox="0 0 200 100" role="img" aria-label={way.map((p) => (p === 'lviv' ? 'Львів' : T.town[p])).join(' – ')}>
      {(Object.keys(ROADS) as Place[]).flatMap((a) =>
        ROADS[a].map((b) => {
          const [[x, y], [u, v]] = [PLACES[a], PLACES[b]]
          return <path key={a + b} className={passed(a, b) ? 'passed' : a === here && open.includes(b) ? 'open' : undefined} d={`M${x} ${y}L${u} ${v}`} />
        }),
      )}
      {(Object.keys(PLACES) as Place[]).map((p) => {
        const [x, y, below] = PLACES[p]
        return (
          <g key={p} className={way.includes(p) ? 'passed' : undefined}>
            <circle cx={x} cy={y} r={p === here ? 6 : 4.5} />
            <text x={x} y={below ? y + 17 : y - 10} textAnchor="middle">
              {p === 'lviv' ? 'Львів' : T.town[p]}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
