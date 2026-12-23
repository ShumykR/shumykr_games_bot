import { geoProjection } from 'd3-geo'
import { territory as t, type MapConfig } from './config.ts'

// Winkel tripel: the familiar atlas look, with little distortion of either shapes or areas.
// It is cut in the Bering Strait, just east of the Diomede Islands, so Chukotka stays whole.
const winkelTripel = geoProjection((lambda, phi) => {
  const angle = Math.acos(Math.cos(phi) * Math.cos(lambda / 2))
  const stretch = angle ? angle / Math.sin(angle) : 1
  return [Math.cos(phi) * Math.sin(lambda / 2) * stretch + lambda / Math.PI, (Math.sin(phi) * stretch + phi) / 2]
})
  .rotate([-11.3, 0])
  .scale(1000)
  .translate([0, 0])

// How the six giants are divided; every other country is whole.
const SPLITS: Record<string, Record<string, string[]>> = {
  USA: {
    alaska: ['AK'],
    west: ['WA', 'OR', 'CA', 'NV', 'ID', 'MT', 'WY', 'UT', 'CO', 'AZ', 'NM', 'HI'],
    south: ['TX', 'OK', 'AR', 'LA', 'MS', 'AL', 'TN', 'GA', 'FL', 'SC', 'NC'],
  },
  CAN: { west: ['BC', 'AB', 'SK', 'MB', 'YT', 'NT'] },
  BRA: { north: ['AC', 'AM', 'AP', 'MA', 'MT', 'PA', 'RO', 'RR', 'TO'] },
  CHN: {
    tibet: ['XZ', 'QH'],
    xinjiang: ['XJ'],
    south: ['YN', 'GX', 'GD', 'HI', 'FJ', 'ZJ', 'SH', 'JS', 'SC', 'CQ', 'GZ', 'HN', 'JX', 'HB', 'AH', 'X01~'],
  },
  AUS: { west: ['WA', 'NT', 'X02~'] },
}

// Label shifts in frame units, so that crowded countries get larger counters.
const NUDGES: Record<string, [number, number]> = {
  alps: [-22, 4],
  czechoslovakia: [4, -3],
  hungary: [3, 3],
  laos: [-4, -6],
}

// Caps follow the population in millions: over 150 → 5, 50 to 150 → 4, 15 to 50 → 3, else 2.
export const world: MapConfig = {
  id: 'world2',
  name: { uk: 'Світ', en: 'World' },
  source: 'ne_10m_admin_1_states_provinces',
  dissolve: true,
  longSide: 3000,
  key: (p, [lon, lat]) => {
    const country = p.adm0_a3 as string
    const iso = p.iso_3166_2 as string
    // Crimea and Sevastopol are Ukraine, whatever the source says.
    if (iso === 'UA-43' || iso === 'UA-40') return 'UKR'
    if (country === 'RUS') {
      if (lon < 0 || lon >= 140 || ['RU-PRI', 'RU-KHA', 'RU-AMU', 'RU-YEV', 'RU-SAK'].includes(iso)) return 'RUS-far'
      if (lon < 60) return 'RUS-europe'
      return iso === 'RU-SA' || iso === 'RU-ZAB' || iso === 'RU-BU' || iso === 'RU-IRK' ? 'RUS-east' : 'RUS-west'
    }
    if (country === 'FRA') {
      if (lon < -70 || lat < -10) return 'FRA-overseas'
      return lon < -20 ? 'GUF' : 'FRA'
    }
    const split = SPLITS[country]
    if (!split) return country
    const part = Object.keys(split).find((name) => split[name].includes(iso.slice(3)))
    return `${country}-${part ?? 'rest'}`
  },
  // Antarctica, Svalbard, Hawaii, Fiji, and the Aleutians on the far side of the cut.
  keep: ([lon, lat], key) =>
    key !== 'ATA' &&
    key !== 'ATF' &&
    lat > -56 &&
    !(key === 'NOR' && lat > 72) &&
    !(key === 'FJI' && Math.abs(lon) > 176) &&
    !(key === 'USA-alaska' && (lon > 0 || lon < -168)) &&
    !(key === 'USA-west' && lon < -130),
  projection: () => (at) => winkelTripel(at)!,
  coverage: 5000,
  simplify: 36,
  minArea: 60,
  regions: [
    { id: 'north-america', name: { uk: 'Північна Америка', en: 'North America' }, bonus: 3 },
    { id: 'central-america', name: { uk: 'Центральна Америка', en: 'Central America' }, bonus: 2 },
    { id: 'andes', name: { uk: 'Анди', en: 'Andes' }, bonus: 2 },
    { id: 'brazil', name: { uk: 'Бразилія й Ла-Плата', en: 'Brazil and La Plata' }, bonus: 2 },
    { id: 'north-europe', name: { uk: 'Північна Європа', en: 'Northern Europe' }, bonus: 2 },
    { id: 'west-europe', name: { uk: 'Західна Європа', en: 'Western Europe' }, bonus: 3 },
    { id: 'east-europe', name: { uk: 'Східна Європа', en: 'Eastern Europe' }, bonus: 3 },
    { id: 'north-asia', name: { uk: 'Північна Азія', en: 'North Asia' }, bonus: 2 },
    { id: 'central-asia', name: { uk: 'Центральна Азія', en: 'Central Asia' }, bonus: 2 },
    { id: 'middle-east', name: { uk: 'Близький Схід', en: 'Middle East' }, bonus: 3 },
    { id: 'south-asia', name: { uk: 'Південна Азія', en: 'South Asia' }, bonus: 2 },
    { id: 'east-asia', name: { uk: 'Східна Азія', en: 'East Asia' }, bonus: 3 },
    { id: 'southeast-asia', name: { uk: 'Південно-Східна Азія', en: 'Southeast Asia' }, bonus: 3 },
    { id: 'oceania', name: { uk: 'Океанія', en: 'Oceania' }, bonus: 1 },
    { id: 'north-africa', name: { uk: 'Північна Африка', en: 'North Africa' }, bonus: 2 },
    { id: 'west-africa', name: { uk: 'Західна Африка', en: 'West Africa' }, bonus: 3 },
    { id: 'central-africa', name: { uk: 'Центральна Африка', en: 'Central Africa' }, bonus: 3 },
    { id: 'east-africa', name: { uk: 'Східна Африка', en: 'East Africa' }, bonus: 2 },
    { id: 'south-africa', name: { uk: 'Південна Африка', en: 'Southern Africa' }, bonus: 2 },
  ],
  territories: [
    t('alaska', 'north-america', 2, 'Аляска', 'Alaska', 'USA-alaska'),
    t('canada-west', 'north-america', 2, 'Захід Канади', 'Western Canada', 'CAN-west'),
    t('canada-east', 'north-america', 3, 'Схід Канади', 'Eastern Canada', 'CAN-rest'),
    t('greenland', 'north-america', 2, 'Гренландія', 'Greenland', 'GRL'),
    t('usa-west', 'north-america', 4, 'Захід США', 'Western US', 'USA-west'),
    t('usa-south', 'north-america', 4, 'Південь США', 'Southern US', 'USA-south'),
    t('usa-north', 'north-america', 4, 'Північ США', 'Northern US', 'USA-rest'),

    t('mexico', 'central-america', 4, 'Мексика', 'Mexico', 'MEX'),
    t('guatemala', 'central-america', 3, 'Гватемала', 'Guatemala', 'GTM', 'BLZ', 'SLV'),
    t('nicaragua', 'central-america', 3, 'Нікарагуа', 'Nicaragua', 'HND', 'NIC'),
    t('panama', 'central-america', 2, 'Панама', 'Panama', 'CRI', 'PAN'),
    t('cuba', 'central-america', 2, 'Куба', 'Cuba', 'CUB', 'JAM', 'BHS'),
    t('hispaniola', 'central-america', 3, 'Гаїті', 'Hispaniola', 'HTI', 'DOM', 'PRI'),

    t('colombia', 'andes', 4, 'Колумбія', 'Colombia', 'COL'),
    t('venezuela', 'andes', 3, 'Венесуела', 'Venezuela', 'VEN', 'TTO'),
    t('ecuador', 'andes', 3, 'Еквадор', 'Ecuador', 'ECU'),
    t('peru', 'andes', 3, 'Перу', 'Peru', 'PER'),
    t('bolivia', 'andes', 2, 'Болівія', 'Bolivia', 'BOL'),
    t('chile', 'andes', 3, 'Чилі', 'Chile', 'CHL'),

    t('guianas', 'brazil', 2, 'Гвіана', 'Guianas', 'GUY', 'SUR', 'GUF'),
    t('amazonia', 'brazil', 3, 'Амазонія', 'Amazonia', 'BRA-north'),
    t('brazil', 'brazil', 5, 'Бразилія', 'Brazil', 'BRA-rest'),
    t('paraguay', 'brazil', 2, 'Парагвай', 'Paraguay', 'PRY'),
    t('uruguay', 'brazil', 2, 'Уругвай', 'Uruguay', 'URY'),
    t('argentina', 'brazil', 3, 'Аргентина', 'Argentina', 'ARG', 'FLK'),

    t('iceland', 'north-europe', 2, 'Ісландія', 'Iceland', 'ISL'),
    t('norway', 'north-europe', 2, 'Норвегія', 'Norway', 'NOR'),
    t('sweden', 'north-europe', 2, 'Швеція', 'Sweden', 'SWE'),
    t('finland', 'north-europe', 2, 'Фінляндія', 'Finland', 'FIN', 'ALD'),
    t('denmark', 'north-europe', 2, 'Данія', 'Denmark', 'DNK'),
    t('baltics', 'north-europe', 2, 'Балтія', 'Baltics', 'EST', 'LVA', 'LTU'),

    t('ireland', 'west-europe', 2, 'Ірландія', 'Ireland', 'IRL'),
    t('britain', 'west-europe', 4, 'Британія', 'Britain', 'GBR', 'IMN'),
    t('france', 'west-europe', 4, 'Франція', 'France', 'FRA', 'MCO'),
    t('benelux', 'west-europe', 3, 'Бенілюкс', 'Benelux', 'NLD', 'BEL', 'LUX'),
    t('germany', 'west-europe', 4, 'Німеччина', 'Germany', 'DEU'),
    t('alps', 'west-europe', 3, 'Альпи', 'Alps', 'CHE', 'AUT', 'LIE'),
    t('italy', 'west-europe', 4, 'Італія', 'Italy', 'ITA', 'SMR', 'VAT', 'MLT'),
    t('spain', 'west-europe', 3, 'Іспанія', 'Spain', 'ESP', 'AND', 'GIB'),
    t('portugal', 'west-europe', 2, 'Португалія', 'Portugal', 'PRT'),

    t('poland', 'east-europe', 3, 'Польща', 'Poland', 'POL'),
    t('czechoslovakia', 'east-europe', 3, 'Чехія й Словаччина', 'Czechia, Slovakia', 'CZE', 'SVK'),
    t('hungary', 'east-europe', 2, 'Угорщина', 'Hungary', 'HUN'),
    t('adriatic', 'east-europe', 2, 'Адріатика', 'Adriatic', 'SVN', 'HRV', 'BIH'),
    t('balkans', 'east-europe', 3, 'Балкани', 'Balkans', 'SRB', 'MNE', 'KOS', 'MKD', 'ALB'),
    t('greece', 'east-europe', 2, 'Греція', 'Greece', 'GRC', 'CYP', 'CYN'),
    t('bulgaria', 'east-europe', 2, 'Болгарія', 'Bulgaria', 'BGR'),
    t('romania', 'east-europe', 3, 'Румунія', 'Romania', 'ROU', 'MDA'),
    t('belarus', 'east-europe', 2, 'Білорусь', 'Belarus', 'BLR'),
    t('ukraine', 'east-europe', 3, 'Україна', 'Ukraine', 'UKR'),

    t('russia', 'north-asia', 4, 'Росія', 'Russia', 'RUS-europe'),
    t('siberia', 'north-asia', 3, 'Сибір', 'Siberia', 'RUS-west'),
    t('yakutia', 'north-asia', 2, 'Якутія', 'Yakutia', 'RUS-east'),
    t('far-east', 'north-asia', 2, 'Далекий Схід', 'Far East', 'RUS-far'),
    t('mongolia', 'north-asia', 2, 'Монголія', 'Mongolia', 'MNG'),

    t('kazakhstan', 'central-asia', 3, 'Казахстан', 'Kazakhstan', 'KAZ', 'KAB'),
    t('uzbekistan', 'central-asia', 3, 'Узбекистан', 'Uzbekistan', 'UZB'),
    t('turkmenistan', 'central-asia', 2, 'Туркменістан', 'Turkmenistan', 'TKM'),
    t('pamir', 'central-asia', 3, 'Памір', 'Pamir', 'KGZ', 'TJK'),
    t('afghanistan', 'central-asia', 3, 'Афганістан', 'Afghanistan', 'AFG'),

    t('turkey', 'middle-east', 4, 'Туреччина', 'Turkey', 'TUR'),
    t('caucasus', 'middle-east', 3, 'Закавказзя', 'Caucasus', 'GEO', 'ARM', 'AZE'),
    t('syria', 'middle-east', 3, 'Сирія', 'Syria', 'SYR', 'LBN'),
    t('levant', 'middle-east', 3, 'Левант', 'Levant', 'ISR', 'PSX', 'JOR'),
    t('iraq', 'middle-east', 3, 'Ірак', 'Iraq', 'IRQ', 'KWT'),
    t('iran', 'middle-east', 4, 'Іран', 'Iran', 'IRN'),
    t('saudi-arabia', 'middle-east', 3, 'Аравія', 'Arabia', 'SAU', 'QAT', 'BHR'),
    t('oman', 'middle-east', 2, 'Оман і ОАЕ', 'Oman and UAE', 'OMN', 'ARE'),
    t('yemen', 'middle-east', 3, 'Ємен', 'Yemen', 'YEM'),

    t('pakistan', 'south-asia', 5, 'Пакистан', 'Pakistan', 'PAK'),
    t('india', 'south-asia', 5, 'Індія', 'India', 'IND', 'KAS'),
    t('nepal', 'south-asia', 3, 'Непал і Бутан', 'Nepal and Bhutan', 'NPL', 'BTN'),
    t('bangladesh', 'south-asia', 5, 'Бангладеш', 'Bangladesh', 'BGD'),
    t('sri-lanka', 'south-asia', 3, 'Шрі-Ланка', 'Sri Lanka', 'LKA'),

    t('tibet', 'east-asia', 2, 'Тибет', 'Tibet', 'CHN-tibet'),
    t('xinjiang', 'east-asia', 3, 'Сіньцзян', 'Xinjiang', 'CHN-xinjiang'),
    t('china-north', 'east-asia', 5, 'Північ Китаю', 'Northern China', 'CHN-rest'),
    t('china-south', 'east-asia', 5, 'Південь Китаю', 'Southern China', 'CHN-south', 'HKG', 'MAC'),
    t('taiwan', 'east-asia', 3, 'Тайвань', 'Taiwan', 'TWN'),
    t('north-korea', 'east-asia', 3, 'КНДР', 'North Korea', 'PRK'),
    t('south-korea', 'east-asia', 4, 'Корея', 'South Korea', 'KOR'),
    t('japan', 'east-asia', 4, 'Японія', 'Japan', 'JPN'),

    t('myanmar', 'southeast-asia', 4, 'М’янма', 'Myanmar', 'MMR'),
    t('thailand', 'southeast-asia', 4, 'Таїланд', 'Thailand', 'THA'),
    t('laos', 'southeast-asia', 2, 'Лаос', 'Laos', 'LAO'),
    t('cambodia', 'southeast-asia', 3, 'Камбоджа', 'Cambodia', 'KHM'),
    t('vietnam', 'southeast-asia', 4, 'В’єтнам', 'Vietnam', 'VNM'),
    t('malaysia', 'southeast-asia', 3, 'Малайзія', 'Malaysia', 'MYS', 'BRN', 'SGP'),
    t('indonesia', 'southeast-asia', 5, 'Індонезія', 'Indonesia', 'IDN', 'TLS'),
    t('philippines', 'southeast-asia', 4, 'Філіппіни', 'Philippines', 'PHL'),

    t('new-guinea', 'oceania', 2, 'Папуа', 'Papua', 'PNG', 'SLB', 'VUT', 'NCL', 'FJI'),
    t('australia-west', 'oceania', 2, 'Захід Австралії', 'Western Australia', 'AUS-west'),
    t('australia-east', 'oceania', 3, 'Схід Австралії', 'Eastern Australia', 'AUS-rest'),
    t('new-zealand', 'oceania', 2, 'Нова Зеландія', 'New Zealand', 'NZL'),

    t('morocco', 'north-africa', 3, 'Марокко', 'Morocco', 'MAR', 'SAH'),
    t('algeria', 'north-africa', 3, 'Алжир', 'Algeria', 'DZA'),
    t('tunisia', 'north-africa', 2, 'Туніс', 'Tunisia', 'TUN'),
    t('libya', 'north-africa', 2, 'Лівія', 'Libya', 'LBY'),
    t('egypt', 'north-africa', 4, 'Єгипет', 'Egypt', 'EGY'),

    t('mauritania', 'west-africa', 2, 'Мавританія', 'Mauritania', 'MRT'),
    t('mali', 'west-africa', 3, 'Малі', 'Mali', 'MLI'),
    t('burkina-faso', 'west-africa', 3, 'Буркіна-Фасо', 'Burkina Faso', 'BFA'),
    t('niger', 'west-africa', 3, 'Нігер', 'Niger', 'NER'),
    t('senegal', 'west-africa', 3, 'Сенегал', 'Senegal', 'SEN', 'GMB', 'GNB'),
    t('guinea', 'west-africa', 3, 'Гвінея', 'Guinea', 'GIN', 'SLE', 'LBR'),
    t('ivory-coast', 'west-africa', 3, 'Кот-д’Івуар', 'Ivory Coast', 'CIV'),
    t('ghana', 'west-africa', 4, 'Гана', 'Ghana', 'GHA', 'TGO', 'BEN'),
    t('nigeria', 'west-africa', 5, 'Нігерія', 'Nigeria', 'NGA'),

    t('chad', 'central-africa', 3, 'Чад', 'Chad', 'TCD'),
    t('cameroon', 'central-africa', 3, 'Камерун', 'Cameroon', 'CMR'),
    t('car', 'central-africa', 2, 'ЦАР', 'CAR', 'CAF'),
    t('gabon', 'central-africa', 2, 'Габон', 'Gabon', 'GAB', 'GNQ'),
    t('congo', 'central-africa', 2, 'Конго', 'Congo', 'COG'),
    t('dr-congo', 'central-africa', 4, 'ДР Конго', 'DR Congo', 'COD'),
    t('angola', 'central-africa', 3, 'Ангола', 'Angola', 'AGO'),

    t('sudan', 'east-africa', 4, 'Судан', 'Sudan', 'SDN'),
    t('south-sudan', 'east-africa', 2, 'Півд. Судан', 'South Sudan', 'SDS'),
    t('ethiopia', 'east-africa', 4, 'Ефіопія', 'Ethiopia', 'ETH', 'ERI', 'DJI'),
    t('somalia', 'east-africa', 3, 'Сомалі', 'Somalia', 'SOM', 'SOL'),
    t('kenya', 'east-africa', 4, 'Кенія', 'Kenya', 'KEN'),
    t('uganda', 'east-africa', 4, 'Уганда', 'Uganda', 'UGA', 'RWA', 'BDI'),
    t('tanzania', 'east-africa', 4, 'Танзанія', 'Tanzania', 'TZA'),

    t('zambia', 'south-africa', 3, 'Замбія', 'Zambia', 'ZMB', 'MWI'),
    t('mozambique', 'south-africa', 3, 'Мозамбік', 'Mozambique', 'MOZ'),
    t('zimbabwe', 'south-africa', 3, 'Зімбабве', 'Zimbabwe', 'ZWE'),
    t('botswana', 'south-africa', 2, 'Ботсвана', 'Botswana', 'BWA'),
    t('namibia', 'south-africa', 2, 'Намібія', 'Namibia', 'NAM'),
    t('south-africa', 'south-africa', 4, 'ПАР', 'South Africa', 'ZAF', 'LSO', 'SWZ'),
    t('madagascar', 'south-africa', 3, 'Мадагаскар', 'Madagascar', 'MDG'),
  ].map((territory) => ({ ...territory, nudge: NUDGES[territory.id] })),
  seaLinks: [
    ['alaska', 'far-east'],
    ['greenland', 'canada-east'],
    ['greenland', 'iceland'],
    ['iceland', 'norway'],
    ['iceland', 'britain'],
    ['britain', 'norway'],
    ['britain', 'france'],
    ['britain', 'benelux'],
    ['denmark', 'sweden'],
    ['finland', 'baltics'],
    ['spain', 'morocco'],
    ['italy', 'tunisia'],
    ['italy', 'greece'],
    ['cuba', 'usa-south'],
    ['cuba', 'mexico'],
    ['cuba', 'hispaniola'],
    ['hispaniola', 'venezuela'],
    ['amazonia', 'guinea'],
    ['madagascar', 'mozambique'],
    ['madagascar', 'tanzania'],
    ['yemen', 'ethiopia'],
    ['yemen', 'somalia'],
    ['iran', 'oman'],
    ['sri-lanka', 'india'],
    ['taiwan', 'china-south'],
    ['taiwan', 'philippines'],
    ['taiwan', 'japan'],
    ['japan', 'south-korea'],
    ['japan', 'far-east'],
    ['philippines', 'malaysia'],
    ['vietnam', 'philippines'],
    ['indonesia', 'australia-west'],
    ['new-guinea', 'australia-east'],
    ['new-zealand', 'australia-east'],
  ],
}
