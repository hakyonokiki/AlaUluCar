import { data } from './metro-data.js';

export const metroLines = data.map(([id, name, color, stations]) => ({
  id, number: id, name, color,
  stations: stations.split('|').map(name => ({ name, id: `${id}:${name.toLocaleLowerCase('ru').replaceAll('ё', 'е')}` }))
}));

const byId = new Map(metroLines.flatMap(line => line.stations.map(station => [station.id, { ...station, line }])));

export function findStation(id) {
  return byId.get(id) || null;
}

export function isDate(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day < '1900-01-01') return false;
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

const moscowDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow', dateStyle: 'short' });

export function todayMoscow() {
  return moscowDate.format(new Date());
}
