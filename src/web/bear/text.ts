/** Every word of the bear. Ukrainian only. */
import type { Part } from '../../bear/parts'
import type { FallKind } from '../../bear/ride'
import type { Animal, Ground } from '../../bear/road'

const PART: Record<Part, string> = { leftFoot: 'ліва нога', rightFoot: 'права нога', leftHand: 'ліва рука', rightHand: 'права рука', body: 'тулуб' }

export const T = {
  title: 'Ведмідь на велосипеді',
  about: 'Один ведмідь на всіх, у кожного своя кінцівка. Довезіть вулик, мед і торт на ярмарок.',
  create: 'Покликати друзів',
  back: 'Назад у кімнату',
  games: 'Усі ігри',
  createFailed: 'Не вдалося створити кімнату. Спробуйте ще раз.',
  connecting: 'З’єднуємося…',
  offline: 'Немає мережі. З’єднаємося, щойно вона з’явиться.',
  reconnecting: 'Зв’язок зник, з’єднуємося…',
  invited: 'Вас кличуть покрутити педалі.',
  join: 'Зайти',
  youPlayAs: 'Ви граєте як',
  change: 'Змінити',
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
  leave: 'Вийти',
  away: 'не на зв’язку',
  cargo: (n: number) => `Вантаж ${n}`,
  metres: (d: number, all: number) => `${d} м із ${all}`,
  ping: (ms: number) => `зв’язок ${ms} мс`,
  go: 'Рушаймо!',
  fell: { bale: 'Копиця!', cow: 'Корова!', tipped: 'Бах!', bushes: 'У кущі!' } satisfies Record<FallKind, string>,
  lost: ['Вулик!', 'Мед!', 'Торт!'],
  both: 'Крутіть удвох!',
  apart: 'Тягніть в один бік!',
  slow: 'Швидше, бо впадемо!',
  resting: 'Ведмідь чекає. Торкніться своєї частини',
  flat: 'Цей пристрій не показує 3D.',
  answers: { goose: 'Ґа-ґа-ґа!', cow: 'Му-у-у?', hedgehog: 'Пф-ф!', dog: 'Гав! Гав!' } satisfies Record<Animal, string>,
  ground: { asphalt: 'Асфальт', dirt: 'Ґрунтівка', cobbles: 'Бруківка', meadow: 'Дорога скінчилась!', gravel: 'Гравій' } satisfies Record<Ground, string>,
  bell: 'Дзвінок',
  arrived: 'Доїхали!',
  result: (cargo: number, falls: number, seconds: number) => `Довезли ${cargo} із 3. Падінь: ${falls}. Час: ${seconds} с.`,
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
  if (parts.length === 2) return parts[0] === 'leftFoot' ? 'ліва половина' : 'права половина'
  return PART[parts[0]] ?? ''
}
