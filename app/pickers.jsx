'use client';

import { useEffect, useRef, useState } from 'react';
import { findStation, metroLines, todayMoscow } from '../lib/metro.js';
import { Icon } from './icons.jsx';

const months = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayLabel = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'full', timeZone: 'UTC' });
const toDay = date => date.toISOString().slice(0, 10);
const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const normalize = value => value.trim().toLocaleLowerCase('ru').replaceAll('ё', 'е');
const luminance = hex => {
  const rgb = hex.slice(1).match(/../g).map(channel => parseInt(channel, 16) / 255)
    .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
  return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
};

export function MetroBadge({ line }) {
  return <span aria-hidden="true" className="metro-badge" style={{ background: line.color, color: luminance(line.color) > .179 ? '#111' : '#fff' }}>{line.number}</span>;
}

export function PickerField({ title, value, icon, line, onClick }) {
  return <button type="button" className="picker-field" onClick={onClick} aria-haspopup="dialog">
    {line ? <MetroBadge line={line} /> : <span className="picker-field-icon"><Icon name={icon} size={21} /></span>}
    <span><span className="picker-caption">{title}</span><strong>{value}</strong></span><Icon name="chevron" size={19} />
  </button>;
}

function DatePicker({ value, onSelect, optional }) {
  const today = todayMoscow();
  const initialDay = value && value >= today ? value : today;
  const [month, setMonth] = useState(initialDay.slice(0, 7));
  const [day, setDay] = useState(value >= today ? value : '');
  const [year, number] = month.split('-').map(Number);
  const start = new Date(Date.UTC(year, number - 1, 1));
  const count = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const offset = (start.getUTCDay() + 6) % 7;
  const lastMonth = `${Number(today.slice(0, 4)) + 1}${today.slice(4, 7)}`;
  const move = amount => setMonth(toDay(new Date(Date.UTC(year, number - 1 + amount, 1))).slice(0, 7));

  return <div className="date-screen">
    <div className="calendar-heading">
      <button type="button" className="icon-button" aria-label="Предыдущий месяц" disabled={month <= today.slice(0, 7)} onClick={() => move(-1)}><Icon name="back" size={20} /></button>
      <strong aria-live="polite">{months.format(start)}</strong>
      <button type="button" className="icon-button" aria-label="Следующий месяц" disabled={month >= lastMonth} onClick={() => move(1)}><Icon name="chevron" size={20} /></button>
    </div>
    <div className="calendar-days">
      {weekdays.map(label => <span key={label}>{label}</span>)}
      {Array.from({ length: offset }, (_, i) => <span key={`blank-${i}`} />)}
      {Array.from({ length: count }, (_, i) => {
        const date = new Date(Date.UTC(year, number - 1, i + 1));
        const iso = toDay(date);
        return <button type="button" key={iso} aria-label={dayLabel.format(date)} aria-pressed={iso === day} aria-current={iso === today ? 'date' : undefined} disabled={iso < today} onClick={() => setDay(iso)}>{i + 1}</button>;
      })}
    </div>
    <div className="picker-actions">
      <button type="button" className="button primary" onClick={() => onSelect(day)} disabled={!day}>Выбрать дату</button>
      {optional && <button type="button" className="button secondary" onClick={() => onSelect('')}>Любая дата</button>}
    </div>
  </div>;
}

function MetroPicker({ active, value, optional, onLine, onSelect }) {
  const [query, setQuery] = useState('');
  const line = metroLines.find(item => item.id === active);
  if (!line) return <div className="metro-list">
    {optional && <button className="metro-choice" type="button" onClick={() => onSelect({ line: '', station: '' })} aria-pressed={!value.line}>
      <span className="picker-field-icon"><Icon name="train" size={22} /></span><strong>Все линии</strong><Icon name={!value.line ? 'check' : 'chevron'} size={20} />
    </button>}
    {metroLines.map(item => (
      <button className="metro-choice" type="button" key={item.id} onClick={() => onLine(item.id)} aria-current={item.id === value.line ? 'true' : undefined} style={{ '--metro-color': item.color }}>
        <MetroBadge line={item} /><strong>{item.name}</strong><Icon name="chevron" size={20} />
      </button>
    ))}
  </div>;

  const stations = line.stations.filter(item => normalize(item.name).includes(normalize(query)));
  return <>
    <p className="picker-line"><MetroBadge line={line} />{line.name}</p>
    <label className="field station-search"><span>Поиск станции</span><input type="search" placeholder="Название станции" value={query} onChange={event => setQuery(event.target.value)} /></label>
    <div className="metro-list">
      {optional && !query.trim() && <button type="button" className="metro-choice" onClick={() => onSelect({ line: line.id, station: '' })} aria-pressed={line.id === value.line && !value.station}>
        <span className="picker-field-icon"><Icon name="train" size={20} /></span><strong>Все станции линии</strong><Icon name="check" size={20} />
      </button>}
      {stations.map(station => (
        <button type="button" className="metro-choice station-choice" key={station.id} aria-pressed={station.id === value.station} onClick={() => onSelect({ line: line.id, station: station.id })}>
          <span className="metro-dot" style={{ background: line.color }} /><strong>{station.name}</strong><Icon name="check" size={20} />
        </button>
      ))}
      {!stations.length && <p className="muted">Станция не найдена.</p>}
    </div>
  </>;
}

export function FilterScreen({ picker, back, onLine, onSelect }) {
  const heading = useRef(null);
  const date = picker.kind === 'date';
  const title = date ? 'Дата смены' : picker.active ? 'Станция метро' : 'Линия метро';
  useEffect(() => {
    window.scrollTo({ top: 0 });
    heading.current?.focus({ preventScroll: true });
  }, [title]);

  return <section className="picker-screen" role="dialog" aria-modal="true" aria-labelledby="picker-title"
    onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); back(); } }}>
    <button type="button" className="text-button picker-back" onClick={back}><Icon name="back" size={20} />Назад</button>
    <h1 id="picker-title" ref={heading} tabIndex={-1}>{title}</h1>
    {date ? <DatePicker value={picker.value} onSelect={onSelect} optional={picker.optional} /> :
      <MetroPicker key={picker.active || 'lines'} active={picker.active} value={picker.value} onLine={onLine} onSelect={onSelect} optional={picker.optional} />}
  </section>;
}

export function MetroFilterFields({ value, onPick, onChange, optional }) {
  const station = findStation(value.station);
  const line = metroLines.find(item => item.id === value.line);
  function open(active = '') {
    onPick({ kind: 'metro', active, value, optional, onSelect: onChange });
  }
  return <>
    <PickerField title="Линия метро" value={line?.name || (optional ? 'Все линии' : 'Выбрать линию')} icon="train" line={line} onClick={() => open()} />
    <PickerField title="Станция" value={station?.name || (optional ? 'Все станции' : 'Выбрать станцию')} icon="pin" onClick={() => open(line?.id)} />
  </>;
}
