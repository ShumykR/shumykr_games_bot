/** Every word of the bear. Ukrainian only. */
import type { Part } from '../../bear/parts'
import type { Medal } from '../../bear/medals'
import type { FallKind } from '../../bear/ride'
import type { Animal, Place } from '../../bear/road'

const PART: Record<Part, string> = { leftFoot: 'ліва нога', rightFoot: 'права нога', leftHand: 'ліва рука', rightHand: 'права рука', body: 'тулуб' }

const plural = (n: number, one: string, few: string, many: string) => (n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many)

export const T = {
  title: 'Ведмідь на велосипеді',
  about: 'Один ведмідь на всіх, у кожного своя кінцівка. Довезіть вулик, мед і торт на ярмарок: що більше вціліє, то більше очок.',
  create: 'Покликати друзів',
  alone: 'Їхати без друзів',
  back: 'Назад у кімнату',
  games: 'Усі ігри',
  createFailed: 'Не вдалося створити кімнату. Спробуйте ще раз.',
  connecting: 'З’єднуємося…',
  offline: 'Немає мережі. З’єднаємося, щойно вона з’явиться.',
  reconnecting: 'Зв’язок зник, з’єднуємося…',
  invited: 'Вас кличуть покрутити педалі.',
  join: 'Зайти',
  youPlayAs: 'Ви граєте як',
  lobby: 'Хто за що',
  you: 'ви',
  inviteHint: 'Надішліть друзям посилання. Їхати можна від одного до п’яти.',
  callFriend: 'Покликати друга',
  mute: 'Вимкнути звук',
  unmute: 'Увімкнути звук',
  inviteLink: 'Посилання на кімнату',
  copy: 'Копіювати',
  copied: 'Скопійовано',
  share: 'Надіслати',
  shareText: 'Поможи ведмедю доїхати!',
  begin: 'Їхати',
  waitingHost: (nick: string) => `Поїдемо, коли ${nick} натисне «Їхати»`,
  split: 'Як ділимо ведмедя',
  ways: { halves: 'По половині', roles: 'Кермо / педалі' },
  swap: 'Мінятися місцями',
  swapOne: 'Кожні 25 секунд міняєтеся одне з одним. Можна ввімкнути обидва поділи.',
  swapHint: 'Кожні 25 секунд кожен отримує іншу частину ведмедя.',
  swapOn: 'Дорогою мінятиметеся місцями: кожні 25 секунд кожен отримує іншу частину ведмедя.',
  swapSoon: (part: string) => `Зараз ви – ${part}!`,
  swapped: (part: string) => `Ви – ${part}`,
  leave: 'Вийти',
  away: 'не на зв’язку',
  led: 'веде комп’ютер',
  gone: (nick: string) => `${nick} не на зв’язку. Поки що крутить комп’ютер`,
  returned: (nick: string) => `${nick} знову з вами!`,
  cargo: (n: number) => `Вантаж ×${n}`,
  metres: (d: number, all: number) => `${d} м із ${all}`,
  ping: (ms: number) => `зв’язок ${ms} мс`,
  go: 'Рушаймо!',
  fell: { bale: 'Копиця!', cow: 'Корова!', tipped: 'Бах!', bushes: 'У кущі!', river: 'Бульк!' } satisfies Record<FallKind, string>,
  lost: ['Вулик! Ще раз упадемо – і все', 'Мед!', 'Торт!'],
  both: 'Крутіть удвох!',
  apart: 'Тягніть в один бік!',
  slow: 'Швидше, бо впадемо!',
  resting: 'Ведмідь чекає. Торкніться своєї частини',
  flat: 'Цей пристрій не показує 3D.',
  answers: { goose: 'Ґа-ґа-ґа!', cow: 'Му-у-у?', hedgehog: 'Пф-ф!', dog: 'Гав! Гав!' } satisfies Record<Animal, string>,
  place: { village: 'Село', sunflowers: 'Соняшники', swamp: 'Болото: до стежки!', bridge: 'Попереду місток', hill: 'Пагорб: наляжте!', fair: 'Ярмарок!' } satisfies Record<Place, string>,
  planks: 'Рівно!',
  downhill: 'Униз! Тримайте кермо',
  bell: 'Дзвінок',
  arrived: 'Доїхали!',
  broken: 'Приїхали…',
  short: (metres: number) => `Везти вже нічого, і ведмідь далі не їде. До ярмарку лишалося ${metres} м.`,
  points: (n: number) => `${n} ${plural(n, 'очко', 'очки', 'очок')}`,
  sum: (way: number, time: number, times: number) => `(${way} за дорогу${time ? ` + ${time} за час` : ''}) × ${times} за вантаж`,
  welcome: ['Довезли самих себе. Ярмарок чемно вдає, що так і треба.', 'Вулик на місці. Бджоли вражені поїздкою.', 'Вулик і мед удома. Торт бачили востаннє дорогою.', 'Вулик, мед і торт цілі! Ярмарок аплодує стоячи.'],
  result: (falls: number, seconds: number) => `${falls ? `Падінь: ${falls}` : 'Без жодного падіння'}. Час: ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`,
  medal: {
    motor: 'Нога-мотор', calmFoot: 'Найспокійніша нога', dreamyFoot: 'Нога, що милувалася краєвидом',
    calmHand: 'Найлагідніша рука', boldHand: 'Рука-вихор', ownMind: 'Рука, що мала свою думку', ringer: 'Головний дзвонар',
    dancer: 'Тулуб-танцюрист', rock: 'Тулуб-скеля', heart: 'Душа компанії',
  } satisfies Record<Medal, string>,
  again: 'Ще раз',
  how: { feet: 'Крутіть педаль пальцем по колу.', hands: 'Візьміть ручку керма й тягніть: праву на себе – праворуч, ліву на себе – ліворуч.', body: 'Хиліть ведмедя в бік повороту, за жовтою стрілкою.' },
  notFound: ['Кімнати немає', 'Посилання застаріло. Створіть нову кімнату.'],
  full: ['Усі місця зайняті', 'На велосипеді вже п’ятеро.'],
  started: ['Уже поїхали', 'Зачекайте, доки вони доїдуть, і зайдіть знову.'],
  replaced: ['Гра відкрита деінде', 'Ви зайшли з іншої вкладки або пристрою.'],
  playHere: 'Грати тут',
} as const

/** A rider's part in words. */
export function partName(parts: readonly Part[]): string {
  if (parts.length === 4) return 'увесь ведмідь'
  if (parts.length === 2 && parts[1] === 'rightFoot') return 'обидві ноги'
  if (parts.length === 2 && parts[0] === 'leftHand') return 'обидві руки'
  if (parts.length === 2) return parts[0] === 'leftFoot' ? 'ліва половина' : 'права половина'
  return PART[parts[0]] ?? ''
}
