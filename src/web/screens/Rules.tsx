/** How to play: the turn, the cards and the exact odds of an attack. */
import { winChance } from '../../engine'
import { CARD_TYPES, CONFIG } from '../../engine/config'
import { cardInfoKey, t, type TextKey } from '../i18n'
import { CardFace } from '../match/CardHand'
import { Screen } from './Screen'

const SECTIONS: [TextKey, TextKey[]][] = [
  ['ruleGoalTitle', ['ruleGoal']],
  ['ruleTurnTitle', ['ruleAttack', 'ruleAttackLimit', 'ruleManeuver', 'ruleReinforce', 'ruleCatchUp']],
  ['ruleCapitalTitle', ['ruleCapital']],
  ['ruleCardsTitle', ['ruleCards']],
  ['ruleOnlineTitle', ['ruleOnline']],
]

const ATTACK = [2, 3, 4, 5, 6]
const DEFENSE = [1, 2, 3, 4, 5, 6]

export function RulesContent() {
  const params = {
    rounds: CONFIG.maxRounds,
    penalty: CONFIG.capitalLossPenalty,
    limit: CONFIG.handLimit,
    attacks: CONFIG.attackSchedule.map((row) => t('ruleAttackRow', { round: row.fromRound, n: row.attacks })).join(', '),
    first: CONFIG.firstTurnAttacks,
    capitalAttacks: CONFIG.capitalCaptureAttacks,
    behind: CONFIG.catchUpTerritories,
    help: CONFIG.catchUpMax,
    helpRound: CONFIG.catchUpLastRound,
  }
  return (
    <div className="rules">
      {SECTIONS.map(([title, lines]) => (
        <section key={title} className="card">
          <h2>{t(title)}</h2>
          {lines.map((line) => (
            <p key={line}>{t(line, params)}</p>
          ))}
          {title === 'ruleCardsTitle' && (
            <ul className="rule-cards">
              {CARD_TYPES.map((card) => (
                <li key={card}>
                  <CardFace card={card} />
                  <span>{t(cardInfoKey(card))}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
      <section className="card">
        <h2>{t('oddsTitle')}</h2>
        <p>{t('oddsHint')}</p>
        <table className="odds">
          <thead>
            <tr>
              <th>
                {t('oddsAttack')} ↓
                <br />
                {t('oddsDefense')} →
              </th>
              {DEFENSE.map((d) => (
                <th key={d} scope="col">
                  {d}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ATTACK.map((a) => (
              <tr key={a}>
                <th scope="row">{a}</th>
                {DEFENSE.map((d) => {
                  const p = winChance(a, d)
                  return (
                    <td key={d} className={p >= 0.6 ? 'good' : p >= 0.4 ? '' : 'bad'}>
                      {Math.round(p * 100)}%
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}

export function Rules() {
  return (
    <Screen testid="rules" title={t('howToPlay')}>
      <RulesContent />
    </Screen>
  )
}
