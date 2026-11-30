export const specialties = [
  ['haircut', 'Стрижки'],
  ['color', 'Окрашивание волос'],
  ['styling', 'Укладки и причёски'],
  ['haircare', 'Уход за волосами'],
  ['barber', 'Барберинг'],
  ['manicure', 'Маникюр'],
  ['pedicure', 'Педикюр'],
  ['nails', 'Дизайн и наращивание ногтей'],
  ['brows', 'Брови'],
  ['lashes', 'Ресницы'],
  ['makeup', 'Макияж'],
  ['depilation', 'Депиляция'],
  ['cosmetology', 'Косметология'],
  ['massage', 'Массаж']
];

const labels = new Map(specialties);

export function specialtyLabel(id) {
  return labels.get(id);
}
