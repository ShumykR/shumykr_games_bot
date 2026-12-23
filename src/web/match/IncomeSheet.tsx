/** The breakdown behind a player's "+n". */
import type { GameView, MapDef, PlayerId } from '../../engine/types'
import { t, tx } from '../i18n'
import { incomeBreakdown, type IncomeLine } from './income'

function label(line: IncomeLine): string {
  switch (line.kind) {
    case 'territories':
      return t('incomeTerritories', { n: line.count })
    case 'region':
      return tx(line.name)
    case 'catchUp':
      return t('incomeCatchUp')
    case 'capital':
      return t('incomeCapital')
    case 'minimum':
      return t('incomeMinimum')
    case 'mobilize':
      return t('incomeMobilize')
  }
}

export function IncomeSheet({ map, view, seat, nick, onClose }: { map: MapDef; view: GameView; seat: PlayerId; nick: string; onClose: () => void }) {
  const { items, total } = incomeBreakdown(map, view, seat)
  return (
    <>
      <div className="sheet-shade" onClick={onClose} />
      <div className={`income-sheet p${seat}`} role="dialog" aria-label={t('incomeTitle')} onClick={onClose}>
        <h2>
          <span className="marker" />
          {nick}
        </h2>
        <small>{t('incomeTitle')}</small>
        <dl>
          {items.map((line, i) => (
            <div key={i}>
              <dt>{label(line)}</dt>
              <dd>{line.value < 0 ? `−${-line.value}` : `+${line.value}`}</dd>
            </div>
          ))}
          <div className="income-total">
            <dt>{t('incomeTotal')}</dt>
            <dd>+{total}</dd>
          </div>
        </dl>
      </div>
    </>
  )
}
