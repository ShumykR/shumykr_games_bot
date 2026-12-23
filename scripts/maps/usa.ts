import { geoConicEqualArea } from 'd3-geo'
import { territory as t, type MapConfig, type Project } from './config.ts'
import { magnify } from './warp.ts'

const albers = (rotate: number, parallels: [number, number], scale: number, center: [number, number], to: [number, number]) =>
  geoConicEqualArea().rotate([rotate, 0]).parallels(parallels).center(center).scale(scale).translate(to)

const mainland = albers(96, [29.5, 45.5], 1000, [0, 38], [0, 0])
// Insets sit below the south-west, at their own scales.
const alaska = albers(154, [55, 65], 340, [0, 63], [-360, 290])
const hawaii = albers(157, [8, 18], 1100, [0, 20.5], [-440, 180])
const flat: Project = (at, key) => (key === 'US-AK' ? alaska : key === 'US-HI' ? hawaii : mainland)(at)!

// Label shifts in frame units, so that counters and names do not collide.
const NUDGES: Record<string, [number, number]> = {
  oklahoma: [-3, -1],
  wisconsin: [-12, -6],
  illinois: [1, -16],
  alabama: [-4, 4],
  tennessee: [-23, 2],
  carolinas: [12, -6],
}

// Caps follow the population in millions: 25 and up → 5, 9 to 25 → 4, 4 to 9 → 3, else 2.
export const usa: MapConfig = {
  id: 'usa',
  name: { uk: 'США', en: 'USA' },
  source: 'ne_10m_admin_1_states_provinces',
  dissolve: true,
  key: (p) => (p.adm0_a3 === 'USA' ? (p.iso_3166_2 as string) : (p.adm0_a3 as string)),
  // The far Aleutians and the north-western Hawaiian atolls are too small to show.
  keep: ([lon, lat], key) => (key === 'US-AK' ? lon < -130 && lat > 54 : key !== 'US-HI' || lon > -161),
  // The crowded north-east is magnified.
  projection: () => magnify(flat, [-74, 40.5], [-92, 40.5], 0.9),
  simplify: 14,
  minArea: 60,
  regions: [
    { id: 'pacific', name: { uk: 'Тихий океан', en: 'Pacific' }, bonus: 2 },
    { id: 'mountain', name: { uk: 'Скелясті гори', en: 'Rockies' }, bonus: 3 },
    { id: 'plains', name: { uk: 'Великі рівнини', en: 'Great Plains' }, bonus: 2 },
    { id: 'midwest', name: { uk: 'Середній Захід', en: 'Midwest' }, bonus: 3 },
    { id: 'south', name: { uk: 'Південь', en: 'South' }, bonus: 3 },
    { id: 'northeast', name: { uk: 'Північний Схід', en: 'Northeast' }, bonus: 1 },
  ],
  territories: [
    t('alaska', 'pacific', 2, 'Аляска', 'Alaska', 'US-AK'),
    t('hawaii', 'pacific', 2, 'Гаваї', 'Hawaii', 'US-HI'),
    t('washington', 'pacific', 3, 'Вашингтон', 'Washington', 'US-WA'),
    t('oregon', 'pacific', 3, 'Орегон', 'Oregon', 'US-OR'),
    t('california', 'pacific', 5, 'Каліфорнія', 'California', 'US-CA'),

    t('idaho', 'mountain', 2, 'Айдахо', 'Idaho', 'US-ID'),
    t('montana', 'mountain', 2, 'Монтана', 'Montana', 'US-MT'),
    t('wyoming', 'mountain', 2, 'Вайомінг', 'Wyoming', 'US-WY'),
    t('nevada', 'mountain', 2, 'Невада', 'Nevada', 'US-NV'),
    t('utah', 'mountain', 2, 'Юта', 'Utah', 'US-UT'),
    t('colorado', 'mountain', 3, 'Колорадо', 'Colorado', 'US-CO'),
    t('arizona', 'mountain', 3, 'Аризона', 'Arizona', 'US-AZ'),
    t('new-mexico', 'mountain', 2, 'Нью-Мексико', 'New Mexico', 'US-NM'),

    t('dakotas', 'plains', 2, 'Дакота', 'Dakotas', 'US-ND', 'US-SD'),
    t('nebraska', 'plains', 2, 'Небраска', 'Nebraska', 'US-NE'),
    t('kansas', 'plains', 2, 'Канзас', 'Kansas', 'US-KS'),
    t('oklahoma', 'plains', 3, 'Оклахома', 'Oklahoma', 'US-OK'),
    t('texas', 'plains', 5, 'Техас', 'Texas', 'US-TX'),

    t('minnesota', 'midwest', 3, 'Міннесота', 'Minnesota', 'US-MN'),
    t('wisconsin', 'midwest', 3, 'Вісконсин', 'Wisconsin', 'US-WI'),
    t('michigan', 'midwest', 4, 'Мічиган', 'Michigan', 'US-MI'),
    t('iowa', 'midwest', 2, 'Айова', 'Iowa', 'US-IA'),
    t('illinois', 'midwest', 4, 'Іллінойс', 'Illinois', 'US-IL'),
    t('ohio', 'midwest', 4, 'Огайо', 'Ohio', 'US-OH', 'US-IN'),
    t('missouri', 'midwest', 3, 'Міссурі', 'Missouri', 'US-MO'),

    t('arkansas', 'south', 2, 'Арканзас', 'Arkansas', 'US-AR'),
    t('louisiana', 'south', 3, 'Луїзіана', 'Louisiana', 'US-LA'),
    t('alabama', 'south', 3, 'Алабама', 'Alabama', 'US-AL', 'US-MS'),
    t('tennessee', 'south', 3, 'Теннессі', 'Tennessee', 'US-TN'),
    t('kentucky', 'south', 3, 'Кентуккі', 'Kentucky', 'US-KY'),
    t('virginia', 'south', 4, 'Вірджинія', 'Virginia', 'US-VA', 'US-WV'),
    t('carolinas', 'south', 4, 'Кароліна', 'Carolinas', 'US-NC', 'US-SC'),
    t('georgia', 'south', 4, 'Джорджія', 'Georgia', 'US-GA'),
    t('florida', 'south', 4, 'Флорида', 'Florida', 'US-FL'),

    t('new-york', 'northeast', 4, 'Нью-Йорк', 'New York', 'US-NY'),
    t('pennsylvania', 'northeast', 5, 'Пенсильванія', 'Pennsylvania', 'US-PA', 'US-NJ', 'US-MD', 'US-DE', 'US-DC'),
    t('new-england', 'northeast', 4, 'Нова Англія', 'New England', 'US-ME', 'US-NH', 'US-VT', 'US-MA', 'US-RI', 'US-CT'),
  ].map((territory) => ({ ...territory, nudge: NUDGES[territory.id] })),
  seaLinks: [
    ['alaska', 'california'],
    ['alaska', 'hawaii'],
    ['hawaii', 'california'],
  ],
}
