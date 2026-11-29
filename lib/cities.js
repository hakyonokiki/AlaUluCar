const citiesByZone = {
  'Europe/Kaliningrad': ['Калининград'],
  'Europe/Moscow': ['Архангельск', 'Белгород', 'Брянск', 'Великий Новгород', 'Владимир', 'Волгоград', 'Вологда', 'Воронеж', 'Иваново', 'Йошкар-Ола', 'Казань', 'Калуга', 'Киров', 'Кострома', 'Краснодар', 'Курск', 'Липецк', 'Махачкала', 'Москва', 'Мурманск', 'Набережные Челны', 'Нальчик', 'Нижний Новгород', 'Орёл', 'Пенза', 'Петрозаводск', 'Псков', 'Ростов-на-Дону', 'Рязань', 'Санкт-Петербург', 'Саранск', 'Севастополь', 'Симферополь', 'Смоленск', 'Сочи', 'Ставрополь', 'Тамбов', 'Тверь', 'Тула', 'Чебоксары', 'Ярославль'],
  'Europe/Samara': ['Ижевск', 'Самара', 'Тольятти'],
  'Europe/Astrakhan': ['Астрахань'],
  'Europe/Saratov': ['Саратов', 'Энгельс'],
  'Europe/Ulyanovsk': ['Ульяновск'],
  'Asia/Yekaterinburg': ['Екатеринбург', 'Курган', 'Магнитогорск', 'Нижневартовск', 'Нижний Тагил', 'Оренбург', 'Пермь', 'Сургут', 'Тюмень', 'Уфа', 'Челябинск'],
  'Asia/Omsk': ['Омск'],
  'Asia/Novosibirsk': ['Новосибирск'],
  'Asia/Barnaul': ['Барнаул', 'Бийск', 'Горно-Алтайск'],
  'Asia/Tomsk': ['Томск'],
  'Asia/Novokuznetsk': ['Кемерово', 'Новокузнецк'],
  'Asia/Krasnoyarsk': ['Абакан', 'Красноярск', 'Кызыл', 'Норильск'],
  'Asia/Irkutsk': ['Ангарск', 'Братск', 'Иркутск', 'Улан-Удэ'],
  'Asia/Chita': ['Чита'],
  'Asia/Yakutsk': ['Благовещенск', 'Якутск'],
  'Asia/Vladivostok': ['Артём', 'Владивосток', 'Комсомольск-на-Амуре', 'Находка', 'Уссурийск', 'Хабаровск'],
  'Asia/Sakhalin': ['Южно-Сахалинск'],
  'Asia/Magadan': ['Магадан'],
  'Asia/Kamchatka': ['Петропавловск-Камчатский'],
  'Asia/Anadyr': ['Анадырь']
};

const additionalMoscowTimeCities = ['Адлер', 'Балашиха', 'Королёв', 'Красногорск', 'Люберцы', 'Мытищи', 'Одинцово', 'Подольск', 'Химки'];
const cityTimeZones = new Map(Object.entries(citiesByZone).flatMap(([zone, names]) => names.map(name => [name, zone])));
for (const city of additionalMoscowTimeCities) cityTimeZones.set(city, 'Europe/Moscow');
export const cities = [...cityTimeZones.keys()].sort(new Intl.Collator('ru').compare);
const aliases = new Map(cities.map(city => [city.toLowerCase().replaceAll('ё', 'е'), city]));
aliases.set('петербург', 'Санкт-Петербург');
aliases.set('спб', 'Санкт-Петербург');

export function findCity(value) {
  if (typeof value !== 'string' || value.length > 100) return null;
  const name = aliases.get(value.trim().toLowerCase().replaceAll('ё', 'е').replaceAll(/\s+/g, ' '));
  return name ? { name, zone: cityTimeZones.get(name) } : null;
}
