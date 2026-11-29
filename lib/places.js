import { findCity } from './cities.js';

const centers = {
  'Москва': [55.7558, 37.6176],
  'Мытищи': [55.9116, 37.7308],
  'Королёв': [55.9163, 37.8545],
  'Химки': [55.8893, 37.445],
  'Одинцово': [55.6712, 37.2728],
  'Подольск': [55.4312, 37.5447],
  'Балашиха': [55.8094, 37.9581],
  'Люберцы': [55.6816, 37.8932],
  'Красногорск': [55.8225, 37.3299],
  'Санкт-Петербург': [59.9343, 30.3351],
  'Сочи': [43.5855, 39.7231],
  'Адлер': [43.4356, 39.923],
  'Краснодар': [45.0355, 38.9753],
  'Ростов-на-Дону': [47.2357, 39.7015],
  'Воронеж': [51.6608, 39.2003],
  'Нижний Новгород': [56.3269, 44.0059],
  'Казань': [55.7961, 49.1064],
  'Самара': [53.1959, 50.1002],
  'Ярославль': [57.6261, 39.8845],
  'Волгоград': [48.708, 44.5133],
  'Екатеринбург': [56.8389, 60.6057],
  'Челябинск': [55.1644, 61.4368],
  'Уфа': [54.7388, 55.9721],
  'Пермь': [58.0105, 56.2502],
  'Тюмень': [57.153, 65.5343],
  'Омск': [54.9885, 73.3242],
  'Новосибирск': [55.0302, 82.9204],
  'Красноярск': [56.0153, 92.8932],
  'Иркутск': [52.2869, 104.305],
  'Хабаровск': [48.4802, 135.0719],
  'Владивосток': [43.1155, 131.8855]
};

export const getCenter = city => centers[city] || null;

export function hasCoordinates(point) {
  return Number.isFinite(point?.lat) && Math.abs(point.lat) <= 90 && Number.isFinite(point?.lon) && Math.abs(point.lon) <= 180;
}

export function nearbyCity({ lat, lon }) {
  const weightedDistance = ([cityLat, cityLon]) => Math.hypot(cityLat - lat, (cityLon - lon) * Math.cos(lat * Math.PI / 180));
  const closest = Object.entries(centers).sort(([, a], [, b]) => weightedDistance(a) - weightedDistance(b))[0];
  return weightedDistance(closest[1]) <= 0.25 ? closest[0] : '';
}

export function cityFromText(value) {
  if (!value) return null;
  return findCity(value) || value.split(',').map(part => findCity(part)).find(Boolean) || null;
}

export function readStoredList(key, fallback = []) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null');
    return Array.isArray(value) ? value : fallback;
  } catch { return fallback; }
}

export function saveStoredList(key, values) {
  try { localStorage.setItem(key, JSON.stringify(values)); } catch { return; }
}
