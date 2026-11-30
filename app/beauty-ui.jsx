'use client';

import { useState } from 'react';
import { findStation, metroLines, todayMoscow } from '../lib/metro.js';
import { Icon } from './icons.jsx';

const dates = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', weekday: 'short', timeZone: 'UTC' });
export const formatDate = day => dates.format(new Date(day + 'T00:00:00Z'));
export const money = amount => new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 }).format(amount);
export const statusText = { pending: 'На рассмотрении', confirmed: 'Выход подтверждён', declined: 'Отклонена', cancelled: 'Отменена' };
export const roles = { master: 'Мастер', salon: 'Салон' };

export function Brand() {
  return <span className="brand"><img src="/favicon.svg" width="31" height="31" alt="" /> AlaUlu</span>;
}

export function LinkButton({ icon, children, ...props }) {
  return <button type="button" className="text-button" {...props}>{icon && <Icon name={icon} size={19} />}{children}</button>;
}

export function Heading({ title, eyebrow, children }) {
  return <header className="page-heading">{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h1>{title}</h1>{children && <p>{children}</p>}</header>;
}

export function Avatar({ name, src, large = false }) {
  const [broken, setBroken] = useState('');
  const initials = String(name || '').trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
  return <span className={`avatar ${large ? 'avatar-large' : ''}`} aria-hidden="true">
    {src && broken !== src ? <img src={src} alt="" onError={() => setBroken(src)} /> : initials || <Icon name="user" />}
  </span>;
}

export function Rating({ value, count = 0 }) {
  return <span className="rating"><Icon name="star" size={17} />{count ? <><strong>{Number(value).toFixed(1).replace('.', ',')}</strong><span>({count})</span></> : <span>Пока без оценок</span>}</span>;
}

export function Experience({ years }) {
  if (years == null) return null;
  const last = years % 10;
  const word = years % 100 >= 11 && years % 100 <= 14 ? 'лет' : last === 1 ? 'год' : last >= 2 && last <= 4 ? 'года' : 'лет';
  return <span className="pill">Стаж {years} {word}</span>;
}

export function Station({ id }) {
  const station = findStation(id);
  return station && <span className="station"><span className="metro-dot" style={{ backgroundColor: station.line.color }} />{station.name}</span>;
}

export function MetroFields({ line, station, onChange, required = false }) {
  const branch = metroLines.find(item => item.id === line);
  return <>
    <label className="field"><span>Линия метро</span><select name="line" value={line} onChange={event => onChange(event.target.value, '')} required={required}>
      <option value="">{required ? 'Выберите линию' : 'Все линии'}</option>
      {metroLines.map(item => <option key={item.id} value={item.id}>{item.number} · {item.name}</option>)}
    </select></label>
    <label className="field"><span>Станция</span><select name="station" value={station} onChange={event => onChange(line, event.target.value)} disabled={!branch} required={required}>
      <option value="">{required ? 'Выберите станцию' : 'Все станции'}</option>
      {branch?.stations.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select></label>
  </>;
}

const months = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayLabel = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'full', timeZone: 'UTC' });
const toDay = date => date.toISOString().slice(0, 10);

export function Calendar({ selected, onChange, onClose }) {
  const today = todayMoscow();
  const [month, setMonth] = useState(() => (selected || today).slice(0, 7));
  const [year, number] = month.split('-').map(Number);
  const start = new Date(Date.UTC(year, number - 1, 1));
  const count = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const offset = (start.getUTCDay() + 6) % 7;
  const nextYear = `${Number(today.slice(0, 4)) + 1}${today.slice(4, 7)}`;
  const move = amount => setMonth(toDay(new Date(Date.UTC(year, number - 1 + amount, 1))).slice(0, 7));
  return <section className="calendar" aria-label="Календарь">
    <div className="calendar-heading">
      <button type="button" className="icon-button" aria-label="Предыдущий месяц" disabled={month <= today.slice(0, 7)} onClick={() => move(-1)}><Icon name="back" size={18} /></button>
      <strong aria-live="polite">{months.format(start)}</strong>
      <button type="button" className="icon-button" aria-label="Следующий месяц" disabled={month >= nextYear} onClick={() => move(1)}><Icon name="chevron" size={18} /></button>
    </div>
    <div className="calendar-days">
      {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map(day => <span key={day}>{day}</span>)}
      {Array.from({ length: offset }, (_, i) => <span key={`blank-${i}`} />)}
      {Array.from({ length: count }, (_, i) => {
        const date = new Date(Date.UTC(year, number - 1, i + 1));
        const day = toDay(date);
        return <button type="button" key={day} aria-label={dayLabel.format(date)} aria-pressed={day === selected} disabled={day < today} onClick={() => { onChange(day); onClose(); }}>{i + 1}</button>;
      })}
    </div>
    <LinkButton onClick={() => { onChange(''); onClose(); }}>Любая дата</LinkButton>
  </section>;
}

export function Empty({ icon = 'calendar', title, children }) {
  return <section className="empty panel"><span className="tile-icon"><Icon name={icon} size={27} /></span><h2>{title}</h2>{children}</section>;
}

export function ErrorNotice({ message }) {
  return message ? <p className="notice error" role="alert">{message}</p> : null;
}

export function Loading() {
  return <p className="notice" role="status">Загружаем…</p>;
}

export function ShiftCard({ shift, onClick }) {
  return <article className="shift-card">
    <div className="card-top"><Station id={shift.station_id} />{shift.pay != null && <strong className="payment">{money(shift.pay)}</strong>}</div>
    <button type="button" className="shift-link" onClick={onClick} aria-label={`Открыть смену «${shift.title}»`}><span>{shift.title}</span><Icon name="chevron" size={20} /></button>
    <p className="small muted">{formatDate(shift.day)} · {shift.start_time}–{shift.end_time}</p>
    <div className="card-salon"><Avatar name={shift.salon} src={shift.photo} /><span>{shift.salon}</span>{shift.review_count > 0 && <Rating value={shift.rating} count={shift.review_count} />}</div>
  </article>;
}
