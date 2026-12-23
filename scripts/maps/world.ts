import { geoProjection } from 'd3-geo'
import { territory as t, type MapConfig, type Project } from './config.ts'
import { magnify } from './warp.ts'

// Miller cylindrical, cut in the Bering Strait and stretched for tall phone screens.
const miller = geoProjection((lambda, phi) => [lambda, 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * phi))])
  .rotate([-10.6, 0])
  .scale(1000)
  .translate([0, 0])
const flat: Project = (at) => {
  const [x, y] = miller(at)!
  return [x, y * 1.55]
}
/** Europe, Central America and South America get more room. */
const warped = magnify(magnify(magnify(flat, [15, 48], [68, 48], 1.4), [-82, 15], [-50, 15], 0.7), [-60, -18], [-20, -18], 0.5)

const AMAZON = new Set(['BR-AC', 'BR-AM', 'BR-AP', 'BR-MA', 'BR-MT', 'BR-PA', 'BR-RO', 'BR-RR', 'BR-TO'])

// Label shifts in frame units, so that counters and names do not collide.
const NUDGES: Record<string, [number, number]> = {
  mexico: [-4, -5],
  caribbean: [-5, 1],
  'andes-north': [-2, -8],
  peru: [-7, -4],
  amazonia: [8, -7],
  britain: [0, -27],
  'europe-east': [8, -9],
  ukraine: [2, 8],
  balkans: [-12, 14],
  nile: [-10, -1],
  mongolia: [2, -7],
  arabia: [-6, 2],
  india: [1, 10],
  china: [3, -10],
  'australia-west': [-4, 1],
}

// Caps follow the population in millions: over 300 → 5, 90 to 300 → 4, 25 to 90 → 3, else 2.
export const world: MapConfig = {
  id: 'world',
  name: { uk: 'Світ', en: 'World' },
  source: 'ne_10m_admin_1_states_provinces',
  dissolve: true,
  key: (p, [lon, lat]) => {
    const country = p.adm0_a3 as string
    const iso = p.iso_3166_2 as string
    // Crimea and Sevastopol are Ukraine, whatever the source says.
    if (iso === 'UA-43' || iso === 'UA-40') return 'UKR'
    switch (country) {
      case 'RUS':
        if (iso === 'RU-KGD') return 'RUS-kaliningrad'
        if (lon < 0 || lon >= 140) return 'RUS-far'
        if (lon < 60) return 'RUS-europe'
        return lon < 95 ? 'RUS-west' : 'RUS-east'
      case 'USA':
        if (iso === 'US-AK') return 'USA-alaska'
        if (iso === 'US-HI') return 'USA-hawaii'
        return lon < -97 ? 'USA-west' : 'USA-east'
      case 'CAN':
        return lon < -95 ? 'CAN-west' : 'CAN-east'
      case 'CHN':
        return lon < 104 ? 'CHN-west' : 'CHN-east'
      case 'BRA':
        return AMAZON.has(iso) ? 'BRA-north' : 'BRA-south'
      case 'AUS':
        return lon < 135 ? 'AUS-west' : 'AUS-east'
      case 'IDN':
        return lon > 130 ? 'IDN-papua' : 'IDN'
      case 'FRA':
        if (lon < -70 || lat < -10) return 'FRA-overseas'
        return lon < -20 ? 'GUF' : 'FRA'
      default:
        return country
    }
  },
  // Antarctica, and the Aleutians on the far side of the cut.
  keep: ([lon, lat], key) =>
    key !== 'ATA' &&
    key !== 'ATF' &&
    lat > -56 &&
    !(key === 'NOR' && lat > 72) &&
    !(key === 'USA-alaska' && (lon > 0 || lon < -168)),
  projection: () => warped,
  crop: () => [-4000, flat([0, 79], '')[1], 4000, flat([0, -56], '')[1]],
  coverage: 5000,
  simplify: 24,
  minArea: 45,
  regions: [
    { id: 'north-america', name: { uk: 'Північна Америка', en: 'North America' }, bonus: 3 },
    { id: 'south-america', name: { uk: 'Південна Америка', en: 'South America' }, bonus: 2 },
    { id: 'europe', name: { uk: 'Європа', en: 'Europe' }, bonus: 3 },
    { id: 'africa', name: { uk: 'Африка', en: 'Africa' }, bonus: 3 },
    { id: 'north-asia', name: { uk: 'Північна Азія', en: 'North Asia' }, bonus: 2 },
    { id: 'south-asia', name: { uk: 'Південна Азія', en: 'South Asia' }, bonus: 3 },
    { id: 'oceania', name: { uk: 'Океанія', en: 'Oceania' }, bonus: 1 },
  ],
  territories: [
    t('alaska', 'north-america', 2, 'Аляска', 'Alaska', 'USA-alaska'),
    t('canada-west', 'north-america', 2, 'Юкон', 'Yukon', 'CAN-west'),
    t('canada-east', 'north-america', 3, 'Квебек', 'Quebec', 'CAN-east'),
    t('greenland', 'north-america', 2, 'Гренландія', 'Greenland', 'GRL'),
    t('usa-west', 'north-america', 4, 'Каліфорнія', 'California', 'USA-west', 'USA-hawaii'),
    t('usa-east', 'north-america', 4, 'Аппалачі', 'Appalachia', 'USA-east'),
    t('mexico', 'north-america', 4, 'Мексика', 'Mexico', 'MEX'),
    t(
      'caribbean', 'north-america', 4, 'Кариби', 'Caribbean',
      'GTM', 'BLZ', 'HND', 'SLV', 'NIC', 'CRI', 'PAN', 'CUB', 'HTI', 'DOM', 'JAM', 'BHS', 'PRI', 'TTO',
    ),

    t('andes-north', 'south-america', 3, 'Колумбія', 'Colombia', 'COL', 'VEN', 'GUY', 'SUR', 'GUF'),
    t('peru', 'south-america', 3, 'Анди', 'Andes', 'ECU', 'PER', 'BOL'),
    t('amazonia', 'south-america', 3, 'Амазонія', 'Amazonia', 'BRA-north'),
    t('brazil', 'south-america', 4, 'Бразилія', 'Brazil', 'BRA-south'),
    t('plata', 'south-america', 3, 'Патагонія', 'Patagonia', 'ARG', 'CHL', 'PRY', 'URY', 'FLK'),

    t('britain', 'europe', 3, 'Британія', 'Britain', 'GBR', 'IRL'),
    t('scandinavia', 'europe', 3, 'Скандинавія', 'Scandinavia', 'NOR', 'SWE', 'FIN', 'DNK', 'ISL', 'ALD', 'FRO'),
    t('europe-west', 'europe', 4, 'Піренеї', 'Pyrenees', 'FRA', 'ESP', 'PRT', 'AND', 'MCO'),
    t(
      'europe-center', 'europe', 4, 'Альпи', 'Alps',
      'DEU', 'BEL', 'NLD', 'LUX', 'CHE', 'AUT', 'CZE', 'SVK', 'HUN', 'ITA', 'SVN', 'LIE', 'SMR', 'VAT', 'MLT',
    ),
    t('balkans', 'europe', 3, 'Балкани', 'Balkans', 'HRV', 'BIH', 'SRB', 'MNE', 'KOS', 'MKD', 'ALB', 'GRC', 'BGR', 'ROU'),
    t('ukraine', 'europe', 3, 'Україна', 'Ukraine', 'UKR', 'MDA'),
    t('europe-east', 'europe', 3, 'Балтика', 'Baltic', 'BLR', 'POL', 'LTU', 'LVA', 'EST', 'RUS-kaliningrad'),

    t('maghreb', 'africa', 4, 'Магриб', 'Maghreb', 'MAR', 'SAH', 'DZA', 'TUN', 'LBY'),
    t('nile', 'africa', 4, 'Ніл', 'Nile', 'EGY', 'SDN'),
    t(
      'west-africa', 'africa', 5, 'Сахель', 'Sahel',
      'MRT', 'MLI', 'NER', 'SEN', 'GMB', 'GNB', 'GIN', 'SLE', 'LBR', 'CIV', 'GHA', 'TGO', 'BEN', 'NGA', 'BFA',
    ),
    t('congo', 'africa', 4, 'Конго', 'Congo', 'TCD', 'CAF', 'CMR', 'GNQ', 'GAB', 'COG', 'COD', 'AGO'),
    t(
      'east-africa', 'africa', 5, 'Савана', 'Savanna',
      'ETH', 'ERI', 'DJI', 'SOM', 'SOL', 'KEN', 'UGA', 'RWA', 'BDI', 'TZA', 'SDS',
    ),
    t('south-africa', 'africa', 4, 'Калахарі', 'Kalahari', 'ZAF', 'LSO', 'SWZ', 'NAM', 'BWA', 'ZWE', 'ZMB', 'MWI', 'MOZ'),
    t('madagascar', 'africa', 3, 'Мадагаскар', 'Madagascar', 'MDG'),

    t('russia', 'north-asia', 4, 'Волга', 'Volga', 'RUS-europe'),
    t('siberia', 'north-asia', 3, 'Сибір', 'Siberia', 'RUS-west'),
    t('yakutia', 'north-asia', 2, 'Якутія', 'Yakutia', 'RUS-east'),
    t('kamchatka', 'north-asia', 2, 'Камчатка', 'Kamchatka', 'RUS-far'),
    t('central-asia', 'north-asia', 3, 'Степ', 'Steppe', 'KAZ', 'KAB', 'UZB', 'TKM', 'KGZ', 'TJK'),
    t('mongolia', 'north-asia', 2, 'Монголія', 'Mongolia', 'MNG'),

    t(
      'middle-east', 'south-asia', 4, 'Левант', 'Levant',
      'TUR', 'SYR', 'IRQ', 'LBN', 'ISR', 'PSX', 'JOR', 'CYP', 'CYN', 'GEO', 'ARM', 'AZE',
    ),
    t('arabia', 'south-asia', 3, 'Аравія', 'Arabia', 'SAU', 'YEM', 'OMN', 'ARE', 'QAT', 'KWT', 'BHR'),
    t('persia', 'south-asia', 5, 'Персія', 'Persia', 'IRN', 'AFG', 'PAK'),
    t('india', 'south-asia', 5, 'Індія', 'India', 'IND', 'NPL', 'BTN', 'BGD', 'LKA', 'KAS'),
    t('tibet', 'south-asia', 4, 'Тибет', 'Tibet', 'CHN-west'),
    t('china', 'south-asia', 5, 'Китай', 'China', 'CHN-east', 'HKG', 'MAC', 'TWN', 'PRK', 'KOR'),
    t('japan', 'south-asia', 4, 'Японія', 'Japan', 'JPN'),
    t('indochina', 'south-asia', 4, 'Індокитай', 'Indochina', 'MMR', 'THA', 'LAO', 'KHM', 'VNM'),

    t('indonesia', 'oceania', 5, 'Індонезія', 'Indonesia', 'IDN', 'MYS', 'BRN', 'SGP', 'PHL', 'TLS'),
    t('new-guinea', 'oceania', 2, 'Нова Гвінея', 'New Guinea', 'IDN-papua', 'PNG', 'SLB', 'VUT', 'NCL', 'FJI'),
    t('australia-west', 'oceania', 2, 'Перт', 'Perth', 'AUS-west'),
    t('australia-east', 'oceania', 3, 'Сідней', 'Sydney', 'AUS-east', 'NZL'),
  ].map((territory) => ({ ...territory, nudge: NUDGES[territory.id] })),
  seaLinks: [
    ['alaska', 'kamchatka'],
    ['greenland', 'canada-east'],
    ['greenland', 'scandinavia'],
    ['britain', 'scandinavia'],
    ['britain', 'europe-west'],
    ['europe-west', 'maghreb'],
    ['amazonia', 'west-africa'],
    ['madagascar', 'south-africa'],
    ['madagascar', 'east-africa'],
    ['arabia', 'east-africa'],
    ['japan', 'kamchatka'],
    ['japan', 'china'],
    ['indonesia', 'indochina'],
    ['indonesia', 'china'],
    ['indonesia', 'new-guinea'],
    ['indonesia', 'australia-west'],
    ['new-guinea', 'australia-east'],
  ],
}
