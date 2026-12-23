import { geoConicConformal } from 'd3-geo'
import { territory as t, type MapConfig } from './config.ts'

const conic = geoConicConformal().parallels([40, 62]).rotate([-13, 0]).scale(1000).translate([0, 0])

// Label shifts in frame units, so that crowded countries get larger counters.
const NUDGES: Record<string, [number, number]> = {
  slovenia: [-3, 0],
  croatia: [3, 1],
}

// One territory per country; only those too small to touch join a neighbour. Russia is not on this map.
// Caps follow the population in millions: over 45 → 5, 18 to 45 → 4, 8 to 18 → 3, else 2.
export const europe: MapConfig = {
  id: 'europe2',
  name: { uk: 'Європа', en: 'Europe' },
  source: 'ne_10m_admin_1_states_provinces',
  dissolve: true,
  key: (p) => {
    const iso = p.iso_3166_2 as string
    // Crimea and Sevastopol are Ukraine, whatever the source says.
    return iso === 'UA-43' || iso === 'UA-40' ? 'UKR' : (p.adm0_a3 as string)
  },
  // Overseas land, the Canaries, the Azores, Svalbard and Jan Mayen are not part of the board.
  keep: ([lon, lat]) => lon > -25 && lon < 52 && lat > 34 && lat < 72 && !(lon > -12 && lon < 5 && lat > 69),
  projection: () => (at) => conic(at)!,
  simplify: 9,
  minArea: 9,
  regions: [
    { id: 'north', name: { uk: 'Північ', en: 'North' }, bonus: 2 },
    { id: 'west', name: { uk: 'Захід', en: 'West' }, bonus: 2 },
    { id: 'south', name: { uk: 'Південь', en: 'South' }, bonus: 1 },
    { id: 'center', name: { uk: 'Центр', en: 'Center' }, bonus: 3 },
    { id: 'balkans', name: { uk: 'Балкани', en: 'Balkans' }, bonus: 3 },
    { id: 'east', name: { uk: 'Схід', en: 'East' }, bonus: 3 },
    { id: 'caucasus', name: { uk: 'Туреччина й Кавказ', en: 'Turkey and Caucasus' }, bonus: 2 },
  ],
  territories: [
    t('iceland', 'north', 2, 'Ісландія', 'Iceland', 'ISL'),
    t('norway', 'north', 2, 'Норвегія', 'Norway', 'NOR'),
    t('sweden', 'north', 3, 'Швеція', 'Sweden', 'SWE'),
    t('finland', 'north', 2, 'Фінляндія', 'Finland', 'FIN', 'ALD'),
    t('denmark', 'north', 2, 'Данія', 'Denmark', 'DNK'),

    t('ireland', 'west', 2, 'Ірландія', 'Ireland', 'IRL'),
    t('britain', 'west', 5, 'Британія', 'Britain', 'GBR', 'IMN'),
    t('france', 'west', 5, 'Франція', 'France', 'FRA', 'MCO'),
    t('belgium', 'west', 3, 'Бельгія', 'Belgium', 'BEL', 'LUX'),
    t('netherlands', 'west', 4, 'Нідерланди', 'Netherlands', 'NLD'),

    t('portugal', 'south', 3, 'Португалія', 'Portugal', 'PRT'),
    t('spain', 'south', 5, 'Іспанія', 'Spain', 'ESP', 'AND', 'GIB'),
    t('italy', 'south', 5, 'Італія', 'Italy', 'ITA', 'SMR', 'VAT', 'MLT'),

    t('germany', 'center', 5, 'Німеччина', 'Germany', 'DEU'),
    t('poland', 'center', 4, 'Польща', 'Poland', 'POL'),
    t('czechia', 'center', 3, 'Чехія', 'Czechia', 'CZE'),
    t('slovakia', 'center', 2, 'Словаччина', 'Slovakia', 'SVK'),
    t('austria', 'center', 3, 'Австрія', 'Austria', 'AUT'),
    t('switzerland', 'center', 3, 'Швейцарія', 'Switzerland', 'CHE', 'LIE'),
    t('hungary', 'center', 3, 'Угорщина', 'Hungary', 'HUN'),
    t('slovenia', 'center', 2, 'Словенія', 'Slovenia', 'SVN'),

    t('croatia', 'balkans', 2, 'Хорватія', 'Croatia', 'HRV'),
    t('bosnia', 'balkans', 2, 'Боснія', 'Bosnia', 'BIH'),
    t('serbia', 'balkans', 2, 'Сербія', 'Serbia', 'SRB'),
    t('montenegro', 'balkans', 2, 'Чорногорія', 'Montenegro', 'MNE'),
    t('kosovo', 'balkans', 2, 'Косово', 'Kosovo', 'KOS'),
    t('north-macedonia', 'balkans', 2, 'Півн. Македонія', 'North Macedonia', 'MKD'),
    t('albania', 'balkans', 2, 'Албанія', 'Albania', 'ALB'),
    t('greece', 'balkans', 3, 'Греція', 'Greece', 'GRC'),
    t('bulgaria', 'balkans', 2, 'Болгарія', 'Bulgaria', 'BGR'),

    t('estonia', 'east', 2, 'Естонія', 'Estonia', 'EST'),
    t('latvia', 'east', 2, 'Латвія', 'Latvia', 'LVA'),
    t('lithuania', 'east', 2, 'Литва', 'Lithuania', 'LTU'),
    t('belarus', 'east', 3, 'Білорусь', 'Belarus', 'BLR'),
    t('ukraine', 'east', 4, 'Україна', 'Ukraine', 'UKR'),
    t('moldova', 'east', 2, 'Молдова', 'Moldova', 'MDA'),
    t('romania', 'east', 4, 'Румунія', 'Romania', 'ROU'),

    t('turkey', 'caucasus', 5, 'Туреччина', 'Turkey', 'TUR'),
    t('cyprus', 'caucasus', 2, 'Кіпр', 'Cyprus', 'CYP', 'CYN', 'ESB', 'WSB'),
    t('georgia', 'caucasus', 2, 'Грузія', 'Georgia', 'GEO'),
    t('armenia', 'caucasus', 2, 'Вірменія', 'Armenia', 'ARM'),
    t('azerbaijan', 'caucasus', 3, 'Азербайджан', 'Azerbaijan', 'AZE'),
  ].map((territory) => ({ ...territory, nudge: NUDGES[territory.id] })),
  seaLinks: [
    ['iceland', 'britain'],
    ['iceland', 'norway'],
    ['norway', 'britain'],
    ['norway', 'denmark'],
    ['denmark', 'sweden'],
    ['sweden', 'latvia'],
    ['sweden', 'poland'],
    ['finland', 'estonia'],
    ['britain', 'netherlands'],
    ['britain', 'belgium'],
    ['britain', 'france'],
    ['italy', 'croatia'],
    ['italy', 'albania'],
    ['italy', 'greece'],
    ['turkey', 'cyprus'],
    ['greece', 'cyprus'],
    ['ukraine', 'turkey'],
    ['ukraine', 'georgia'],
  ],
}
