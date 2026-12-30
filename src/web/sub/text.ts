/** Every text of the submarines, in Ukrainian only. */
import { pipeOf } from '../../sub/rules'
import { cellName, colName } from '../../sub/sea'
import type { Heading, Heard, Side, SubEvent, System } from '../../sub/types'

const WHERE = ['північ', 'схід', 'південь', 'захід']
const DISTRICT_ROWS = ['північ', 'центр', 'південь']
const DISTRICT_COLS = ['захід', 'середина', 'схід']
/** The pipes go by their signs: a number would look like an amount. */
const PIPE = ['коло', 'квадрат', 'зірка', 'місяць']
const SYSTEM: Record<System, string> = { torpedo: 'Торпеда', sonar: 'Сонар', silent: 'Тихий хід' }

export const SHORT = ['ПН', 'СХ', 'ПД', 'ЗХ']
export const toward = (h: Heading) => `на ${WHERE[h]}`
export const districtName = (d: number) => `${DISTRICT_ROWS[Math.floor(d / 3)]}, ${DISTRICT_COLS[d % 3]}`
export const systemName = (s: System) => SYSTEM[s]

export const T = {
  title: 'Тихий хід',
  about: 'Два підводні човни в Чорному морі. Ворога не видно, але чути кожен його курс.',
  cadet: 'Проти юнги',
  cadetNote: 'спокійний ворог для першої партії',
  wolf: 'Проти морського вовка',
  wolfNote: 'вмикає сонар і стріляє швидше',
  resume: 'Продовжити партію',
  timer: 'Хід не довше 25 секунд',
  rules: 'Правила',
  games: 'Усі ігри',
  menu: 'Меню',
  goOn: 'Далі грати',
  sound: 'Звук',
  on: 'увімкнено',
  off: 'вимкнено',
  leave: 'Вийти',
  leaveNote: 'партію буде збережено',
  close: 'Зрозуміло',
  turn: 'Хід',
  hull: 'Наш корпус',
  foeHull: 'Корпус ворога',
  chart: 'Морська карта',
  tape: 'Перехоплені курси ворога',
  tapeEmpty: 'Стрічка: тут з’являться курси ворога',
  tapeSilent: 'ТИША',
  tapeUp: 'СПЛИВ',
  place: 'Де починаємо? Торкніться моря.',
  placed: (cell: string) => `Старт у ${cell}. Ворог цього не бачить.`,
  dive: 'Занурення',
  bridge: 'Місток',
  engine: 'Машина',
  ready: 'Готово',
  pickCourse: 'Оберіть курс',
  pickTarget: 'Оберіть ціль',
  course: (h: Heading) => `Курс ${toward(h)}`,
  torpedo: 'Торпеда',
  sonar: 'Сонар',
  silent: 'Тихий хід',
  surface: 'Сплиття',
  surfaceNote: 'Сплиття зітре слід і полагодить усе, але ворог почує наш район.',
  aim: 'ціль на карті',
  target: (cell: string) => `у ${cell}`,
  row: 'скаже рядок',
  col: 'скаже стовпець',
  twoCells: '2 клітинки нечутно',
  broken: 'зламано',
  charge: (n: number, of: number) => `заряд ${n} із ${of}`,
  chargeHere: 'заряд сюди',
  valve: (s: System, h: Heading, pipe: number) => `${SYSTEM[s]}, вентиль ${toward(h)}, труба «${PIPE[pipe]}»`,
  engineLead: (h: Heading | null) => (h === null ? 'Цього ходу нічого не ламається.' : `За курс ${toward(h)} щось зламається. Чим жертвуємо?`),
  lastValve: 'ще один, і труба полагодиться',
  lastHere: (s: System, pipe: number) => `Труба «${PIPE[pipe]}»: ще один, і полагодиться. Він тут, у рядку «${SYSTEM[s]}».`,
  lastThere: (s: System, h: Heading, pipe: number) => `Труба «${PIPE[pipe]}»: ще один, і полагодиться («${SYSTEM[s]}», ${toward(h)}).`,
  engineShort: (h: Heading) => `Курс ${toward(h)} щось ламає.`,
  helpTitle: 'Як працює машина',
  help: [
    'Кожен курс наступного ходу ламає один вентиль у своєму стовпці. Який саме, обираєте ви.',
    'Поки в рядку є хоч один зламаний вентиль, ця система не працює.',
    'Три вентилі з однаковим знаком – одна труба, їх з’єднує лінія. Лінія, що йде за край, продовжується з іншого боку. Зламаються всі три, і труба полагодиться.',
    'Білим обведено останній цілий вентиль труби: ще один, і полагодиться.',
    'Кнопки ліворуч обирають, куди піде заряд за курс.',
  ],
  engineFull: (h: Heading) => `${SHORT[h]}: усе вже зламане, нового не буде.`,
  aiming: 'Ведіть приціл по карті, до 4 клітинок. У червоному колі зачепить і нас.',
  fits: (cell: string) => `Сходиться: ворог може бути в ${cell}.`,
  fitsNot: 'Не сходиться: суша, край карти або він там не міг бути.',
  noWay: 'Нікуди йти: спливайте.',
  hints: [
    'Оберіть курс на компасі й натисніть «Готово». Ворог його почує.',
    'Червоне – слід ворога. Посуньте його по карті: де він сходиться, там ворог і може бути.',
    'Кожен курс щось ламає. Загляньте в «Машину»: там обирають, що саме й куди йде заряд.',
  ],
  hitUs: 'Нас влучили',
  hit: 'Влучання',
  ourHull: 'наш корпус',
  theirHull: 'корпус ворога',
  won: 'Ворог на дні',
  lost: 'Нас потоплено',
  draw: 'Обидва на дні',
  debrief: 'Синій слід ваш, червоний – ворога.',
  replay: 'Хід за ходом',
  again: 'Ще раз',
  statTurns: 'Ходів',
  statShots: 'Наших пострілів',
  statHits: 'з них влучили',
  statMiss: 'Найближчий промах',
  cells: (n: number) => (n % 10 === 1 && n % 100 !== 11 ? `${n} клітинка` : n % 10 > 1 && n % 10 < 5 && (n % 100 < 12 || n % 100 > 14) ? `${n} клітинки` : `${n} клітинок`),
}

const move = (h: Heard) => (h.t === 'course' ? `Ворог іде ${toward(h.heading)}.` : h.t === 'silent' ? 'Ворог пройшов нечутно.' : h.t === 'surface' ? `Ворог сплив: ${districtName(h.district)}.` : '')

/** What happened in a turn, in one or two short sentences. The most urgent comes first. */
export function news(events: SubEvent[], side: Side): string {
  const said: string[] = []
  for (const e of events) {
    if (e.t === 'torpedo') {
      const [ours, theirs] = [e.damage[side], e.damage[1 - side]]
      const where = cellName(e.cell)
      if (e.by === side) said.push(theirs === 2 ? `Пряме влучання в ${where}!` : theirs ? `Зачепили! Ворог був поруч із ${where}.` : `Мимо ${where}.`)
      else said.push(ours ? `Торпеда ворога, ${where}: корпус −${ours}.` : `Торпеда ворога в ${where}, мимо.`)
      if (e.by === side && ours) said.push('Зачепило й нас.')
    }
    if (e.t === 'broke' && e.by === side && e.mended) said.push(`Трубу «${PIPE[pipeOf(e.system, e.heading)]}» полагоджено.`)
    if (e.t === 'sonar') said.push(e.by !== side ? 'Нас торкнувся сонар.' : `Сонар: ворог у ${e.axis === 'row' ? `рядку ${e.at! + 1}` : `стовпці ${colName(e.at!)}`}.`)
    if (e.t === 'moved' && e.by !== side) said.push(move(e.heard))
    if (e.t === 'district' && e.of !== side) said.push(`Його район: ${districtName(e.district)}.`)
  }
  return said.join(' ')
}

export const RULES: [string, string][] = [
  ['Мета', 'Потопіть ворога, не бачачи його. У кожного човна 4 одиниці корпусу.'],
  ['Хід', 'Обидва човни ходять одночасно. Спершу летять торпеди, потім човни рухаються, потім сонар показує нове місце.'],
  ['Курс', 'Одна клітинка на північ, схід, південь або захід. Не можна на сушу, за край і через власний слід. Ворог чує кожен курс.'],
  ['Калька', 'Перехоплені курси складаються в червоний слід. Посувайте його по карті: суцільний – ворог може бути там, пунктир – не може.'],
  ['Заряди', 'Кожен курс дає один заряд. Куди він піде, обираєте в «Машині».'],
  ['Торпеда', '3 заряди, до 4 клітинок. Пряме влучання −2, сусідня клітинка −1. Стріляє туди, де ворог був на початку ходу. Поруч зачепить і вас.'],
  ['Сонар', '2 заряди. Каже правду про рядок або стовпець ворога, на ваш вибір.'],
  ['Тихий хід', '3 заряди. Дві клітинки прямо, а ворог чує лише «тиша».'],
  ['Сплиття', 'Стирає слід і лагодить усе, але видає ваш район. Рятує, коли нікуди йти.'],
  ['Поломки', 'За кожен курс наступного ходу ламається один вентиль у його стовпці. Поки вентиль зламаний, його система не працює. Вентилі з однаковим знаком – одна труба: зламалися всі три, і її полагоджено. Зламані всі три в стовпці – туди не можна йти.'],
  ['Довга партія', 'З 30-го ходу кожні п’ять ходів оголошують район обох човнів.'],
]
