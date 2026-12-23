import { geoConicConformal } from 'd3-geo'
import { territory as t, type MapConfig } from './config.ts'

// Caps follow the area in thousand km²: under 15 → 2, under 21 → 3, under 29 → 4, else 5.
export const ukraine: MapConfig = {
  id: 'ukraine',
  name: { uk: 'Україна', en: 'Ukraine' },
  source: 'ne_10m_admin_1_states_provinces',
  // Selected by ISO code: Natural Earth files Crimea and Sevastopol under another country.
  idProperty: 'iso_3166_2',
  projection: () => geoConicConformal().parallels([46, 51]).rotate([-31, 0]),
  simplify: 55,
  minArea: 150,
  regions: [
    { id: 'west', name: { uk: 'Захід', en: 'West' }, bonus: 3 },
    { id: 'north', name: { uk: 'Північ', en: 'North' }, bonus: 2 },
    { id: 'center', name: { uk: 'Центр', en: 'Center' }, bonus: 3 },
    { id: 'south', name: { uk: 'Південь', en: 'South' }, bonus: 2 },
    { id: 'east', name: { uk: 'Схід', en: 'East' }, bonus: 1 },
  ],
  territories: [
    t('volyn', 'west', 3, 'Волинь', 'Volyn', 'UA-07'),
    t('rivne', 'west', 3, 'Рівненщина', 'Rivne', 'UA-56'),
    t('lviv', 'west', 4, 'Львівщина', 'Lviv', 'UA-46'),
    { ...t('ternopil', 'west', 2, 'Тернопільщина', 'Ternopil', 'UA-61'), nudge: [5, -20] },
    { ...t('ivano-frankivsk', 'west', 2, 'Франківщина', 'Ivano-Frankivsk', 'UA-26'), nudge: [-2, 17] },
    t('zakarpattia', 'west', 2, 'Закарпаття', 'Zakarpattia', 'UA-21'),
    { ...t('chernivtsi', 'west', 2, 'Буковина', 'Chernivtsi', 'UA-77'), nudge: [22, -4] },
    t('khmelnytskyi', 'west', 3, 'Хмельниччина', 'Khmelnytskyi', 'UA-68'),

    t('zhytomyr', 'north', 5, 'Житомирщина', 'Zhytomyr', 'UA-18'),
    t('kyiv', 'north', 4, 'Київщина', 'Kyiv', 'UA-32', 'UA-30'),
    t('chernihiv', 'north', 5, 'Чернігівщина', 'Chernihiv', 'UA-74'),
    t('sumy', 'north', 4, 'Сумщина', 'Sumy', 'UA-59'),

    t('vinnytsia', 'center', 4, 'Вінниччина', 'Vinnytsia', 'UA-05'),
    t('cherkasy', 'center', 3, 'Черкащина', 'Cherkasy', 'UA-71'),
    t('kirovohrad', 'center', 4, 'Кіровоградщина', 'Kirovohrad', 'UA-35'),
    t('poltava', 'center', 4, 'Полтавщина', 'Poltava', 'UA-53'),
    t('dnipro', 'center', 5, 'Дніпровщина', 'Dnipro', 'UA-12'),

    t('odesa', 'south', 5, 'Одещина', 'Odesa', 'UA-51'),
    t('mykolaiv', 'south', 4, 'Миколаївщина', 'Mykolaiv', 'UA-48'),
    t('kherson', 'south', 4, 'Херсонщина', 'Kherson', 'UA-65'),
    t('zaporizhzhia', 'south', 4, 'Запоріжжя', 'Zaporizhzhia', 'UA-23'),
    t('crimea', 'south', 4, 'Крим', 'Crimea', 'UA-43', 'UA-40'),

    t('kharkiv', 'east', 5, 'Харківщина', 'Kharkiv', 'UA-63'),
    t('luhansk', 'east', 4, 'Луганщина', 'Luhansk', 'UA-09'),
    t('donetsk', 'east', 4, 'Донеччина', 'Donetsk', 'UA-14'),
  ],
  seaLinks: [],
}
