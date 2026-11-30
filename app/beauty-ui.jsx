'use client';

import { useState } from 'react';
import { findStation } from '../lib/metro.js';
import { Icon } from './icons.jsx';

const dates = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', weekday: 'short', timeZone: 'UTC' });
export const formatDate = day => dates.format(new Date(day + 'T00:00:00Z'));
export const money = amount => new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 }).format(amount);
export const statusText = { pending: 'На рассмотрении', confirmed: 'Выход подтверждён', declined: 'Отклонена', cancelled: 'Отменена' };
export const roles = { master: 'Мастер', salon: 'Салон' };

export function Brand() {
  return <span className="brand">AlaUlu</span>;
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

export function yearsText(years) {
  const last = years % 10;
  const word = years % 100 >= 11 && years % 100 <= 14 ? 'лет' : last === 1 ? 'год' : last >= 2 && last <= 4 ? 'года' : 'лет';
  return `${years} ${word}`;
}

export function Experience({ years }) {
  return years == null ? null : <span className="pill">Стаж {yearsText(years)}</span>;
}

export function Station({ id }) {
  const station = findStation(id);
  return station && <span className="station"><span className="metro-dot" style={{ backgroundColor: station.line.color }} />{station.name}</span>;
}

export function Field({ name, label, multiline, ...props }) {
  return <label className="field"><span>{label}</span>{multiline ? <textarea name={name} rows={3} {...props} /> : <input name={name} {...props} />}</label>;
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
