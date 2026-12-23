import { geoConicConformal } from 'd3-geo'
import { territory as t, type MapConfig, type Project } from './config.ts'
import { magnify } from './warp.ts'

const conic = geoConicConformal().parallels([40, 62]).rotate([-15, 0]).scale(1000).translate([0, 0])
const flat: Project = (at) => conic(at)!
/** More room for the Balkans, the Alps and Benelux. */
const warped = magnify(magnify(flat, [18, 45], [42, 45], 0.55), [5, 51], [16, 51], 0.5)

// Label shifts in frame units, so that counters and names do not collide.
const NUDGES: Record<string, [number, number]> = {
}

// Caps follow the population in millions: over 45 → 5, 20 to 45 → 4, 9 to 20 → 3, else 2.
export const europe: MapConfig = {
  id: 'europe',
  name: { uk: 'Європа', en: 'Europe' },
  source: 'ne_10m_admin_1_states_provinces',
  dissolve: true,
  key: (p, [lon, lat]) => {
    const country = p.adm0_a3 as string
    const iso = p.iso_3166_2 as string
    // Crimea and Sevastopol are Ukraine, whatever the source says.
    if (iso === 'UA-43' || iso === 'UA-40') return 'UKR-E'
    switch (country) {
      case 'UKR':
        return lon < 31 ? 'UKR-W' : 'UKR-E'
      case 'RUS':
        if (iso === 'RU-KGD') return 'RUS-kaliningrad'
        if (lat < 47 && lon < 50) return 'RUS-caucasus'
        if (lat >= 59) return 'RUS-north'
        return lon > 43 ? 'RUS-volga' : 'RUS-center'
      case 'GBR':
        if (p.geonunit === 'Northern Ireland') return 'GBR-NIR'
        return p.geonunit === 'Scotland' ? 'GBR-SCT' : 'GBR-ENG'
      case 'FRA':
        return lat < 47 ? 'FRA-S' : 'FRA-N'
      case 'DEU':
        return lat < 50.3 ? 'DEU-S' : 'DEU-N'
      case 'ITA':
        return lat < 43 ? 'ITA-S' : 'ITA-N'
      case 'ESP':
        if (lon > -1.8) return 'ESP-E'
        return lat < 39.3 ? 'ESP-S' : 'ESP-N'
      default:
        return country
    }
  },
  // Overseas land, the Canaries, the Azores and Svalbard are not part of the board.
  keep: ([lon, lat]) => lon > -26 && lon < 65 && lat > 33 && lat < 72,
  projection: () => warped,
  crop: () => {
    const x = (lon: number, lat: number) => conic([lon, lat])![0]
    const y = (lon: number, lat: number) => conic([lon, lat])![1]
    return [Math.min(x(-23, 62), x(-12, 36)), y(15, 71.5), x(48, 49), y(15, 34.3)]
  },
  simplify: 42,
  minArea: 60,
  regions: [
    { id: 'north', name: { uk: 'Північ', en: 'North' }, bonus: 2 },
    { id: 'west', name: { uk: 'Захід', en: 'West' }, bonus: 2 },
    { id: 'south', name: { uk: 'Південь', en: 'South' }, bonus: 2 },
    { id: 'center', name: { uk: 'Центр', en: 'Center' }, bonus: 3 },
    { id: 'balkans', name: { uk: 'Балкани', en: 'Balkans' }, bonus: 2 },
    { id: 'east', name: { uk: 'Схід', en: 'East' }, bonus: 3 },
  ],
  territories: [
    t('iceland', 'north', 2, 'Ісландія', 'Iceland', 'ISL'),
    t('norway', 'north', 2, 'Норвегія', 'Norway', 'NOR'),
    t('sweden', 'north', 3, 'Швеція', 'Sweden', 'SWE', 'ALD'),
    t('finland', 'north', 2, 'Фінляндія', 'Finland', 'FIN'),
    t('denmark', 'north', 2, 'Данія', 'Denmark', 'DNK'),

    t('ireland', 'west', 2, 'Ірландія', 'Ireland', 'IRL', 'GBR-NIR'),
    t('scotland', 'west', 2, 'Шотландія', 'Scotland', 'GBR-SCT'),
    t('england', 'west', 5, 'Англія', 'England', 'GBR-ENG', 'IMN'),
    t('benelux', 'west', 4, 'Бенілюкс', 'Benelux', 'NLD', 'BEL', 'LUX'),
    t('france-north', 'west', 4, 'Нормандія', 'Normandy', 'FRA-N'),
    t('france-south', 'west', 4, 'Прованс', 'Provence', 'FRA-S', 'MCO'),

    t('portugal', 'south', 3, 'Португалія', 'Portugal', 'PRT'),
    t('castile', 'south', 3, 'Кастилія', 'Castile', 'ESP-N'),
    t('andalusia', 'south', 3, 'Андалусія', 'Andalusia', 'ESP-S'),
    t('catalonia', 'south', 3, 'Каталонія', 'Catalonia', 'ESP-E', 'AND'),
    t('italy-north', 'south', 4, 'Ломбардія', 'Lombardy', 'ITA-N', 'SMR'),
    t('italy-south', 'south', 4, 'Неаполь', 'Naples', 'ITA-S', 'VAT'),

    t('germany-north', 'center', 5, 'Саксонія', 'Saxony', 'DEU-N'),
    t('germany-south', 'center', 4, 'Баварія', 'Bavaria', 'DEU-S'),
    t('poland', 'center', 4, 'Польща', 'Poland', 'POL', 'RUS-kaliningrad'),
    t('bohemia', 'center', 3, 'Богемія', 'Bohemia', 'CZE', 'SVK'),
    t('alps', 'center', 3, 'Альпи', 'Alps', 'CHE', 'AUT', 'LIE'),
    t('hungary', 'center', 3, 'Угорщина', 'Hungary', 'HUN'),

    t('adriatic', 'balkans', 3, 'Адріатика', 'Adriatic', 'SVN', 'HRV', 'BIH'),
    t('serbia', 'balkans', 3, 'Балкани', 'Balkans', 'SRB', 'MNE', 'KOS', 'MKD'),
    t('romania', 'balkans', 4, 'Румунія', 'Romania', 'ROU', 'MDA'),
    t('bulgaria', 'balkans', 2, 'Болгарія', 'Bulgaria', 'BGR'),
    t('greece', 'balkans', 3, 'Греція', 'Greece', 'GRC', 'ALB'),
    t('anatolia', 'balkans', 5, 'Анатолія', 'Anatolia', 'TUR', 'CYP', 'CYN'),

    t('baltics', 'east', 2, 'Балтія', 'Baltics', 'EST', 'LVA', 'LTU'),
    t('belarus', 'east', 3, 'Білорусь', 'Belarus', 'BLR'),
    t('ukraine-west', 'east', 3, 'Правобережжя', 'Right Bank', 'UKR-W'),
    t('ukraine-east', 'east', 4, 'Лівобережжя', 'Left Bank', 'UKR-E'),
    t('russia-north', 'east', 3, 'Помор’я', 'Pomorye', 'RUS-north'),
    t('russia-center', 'east', 5, 'Верхня Волга', 'Upper Volga', 'RUS-center'),
    t('russia-volga', 'east', 4, 'Поволжя', 'Volga', 'RUS-volga'),
    t('caucasus', 'east', 4, 'Кавказ', 'Caucasus', 'RUS-caucasus', 'GEO', 'ARM', 'AZE'),
  ].map((territory) => ({ ...territory, nudge: NUDGES[territory.id] })),
  seaLinks: [
    ['iceland', 'scotland'],
    ['iceland', 'norway'],
    ['norway', 'scotland'],
    ['norway', 'denmark'],
    ['denmark', 'sweden'],
    ['finland', 'baltics'],
    ['ireland', 'scotland'],
    ['ireland', 'england'],
    ['england', 'benelux'],
    ['england', 'france-north'],
    ['italy-south', 'greece'],
    ['italy-south', 'adriatic'],
  ],
}
