import { useEffect, useRef, useState } from 'react';
import { cities, findCity } from '../lib/cities.js';
import { Icon } from './icons.jsx';

const rubles = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 2, minimumFractionDigits: 0 });
const calendar = new Intl.DateTimeFormat('ru-RU', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const plural = new Intl.PluralRules('ru-RU');
const defaultZone = 'Europe/Moscow';
export const money = value => rubles.format(value / 100);
export const dateTitle = value => value ? calendar.format(new Date(`${value}T12:00:00Z`)) : 'Любая дата';
export const seatsTitle = value => `${value} ${{ one: 'место', few: 'места', many: 'мест', other: 'места' }[plural.select(value)]}`;
const passengerTitle = value => `${value} ${{ one: 'пассажир', few: 'пассажира', many: 'пассажиров', other: 'пассажира' }[plural.select(value)]}`;
export const today = (zone = defaultZone) => new Intl.DateTimeFormat('sv-SE', { timeZone: zone, dateStyle: 'short' }).format(new Date());
export const duration = value => [Math.floor(value / 60) ? `${Math.floor(value / 60)} ч` : '', value % 60 ? `${value % 60} мин` : ''].filter(Boolean).join(' ');
export const statuses = { pending: 'Ждёт подтверждения', confirmed: 'Подтверждена', declined: 'Отклонена', cancelled: 'Отменена' };
export const blankSearch = { from: '', to: '', day: '', returnDay: '', seats: 1 };

export async function api(path, { data, signal, initData = '' } = {}) {
  const headers = {};
  if (initData) headers['X-Telegram-Init-Data'] = initData;
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`/api/${path}`, { headers, signal, cache: 'no-store', method: data === undefined ? 'GET' : 'POST', body: data === undefined ? undefined : JSON.stringify(data) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Не удалось выполнить запрос.');
  return result;
}

export function Button({ children, icon, variant = 'secondary', className = '', type = 'button', ...props }) {
  return <button type={type} className={`button ${variant} ${className}`} {...props}>{icon && <Icon name={icon} size={19} />}{children}</button>;
}

export function Avatar({ name, photo, large = false }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  return <span className={`avatar${large ? ' avatar-large' : ''}`}>{photo ? <img src={photo} alt="" /> : initials}</span>;
}

export function Navigation({ page, go }) {
  const pages = [['home', 'Искать', 'search'], ['publish', 'Опубликовать', 'plus'], ['trips', 'Ваши поездки', 'ticket'], ['inbox', 'Входящие', 'chat'], ['profile', 'Профиль', 'user']];
  const active = { results: 'home', detail: 'home', conversation: 'inbox' }[page] || page;
  return <nav className="bottom-nav" aria-label="Основное меню"><div className="bottom-nav-inner">{pages.map(([key, label, glyph]) => <button key={key} type="button" aria-current={active === key ? 'page' : undefined} className={`nav-link ${active === key ? 'selected' : ''}`} onClick={() => go(key)}><Icon name={glyph} size={25} /><span>{label}</span></button>)}</div></nav>;
}

export function PageTitle({ title, subtitle, back, children }) {
  return <div className="page-head">{back && <Button onClick={back} icon="back" variant="quiet" className="back-button">Назад</Button>}{children}<h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>;
}

export function SectionTitle({ title, children }) {
  return <div className="section-heading"><h2>{title}</h2>{children}</div>;
}

export function Empty({ icon = 'car', title, note, children }) {
  return <div className="empty"><span className="route-icon mint"><Icon name={icon} size={25} /></span><h2>{title}</h2>{note && <p>{note}</p>}{children}</div>;
}

export function Login({ botName }) {
  const link = /^[a-z][a-z\d_]{4,31}$/i.test(botName) && `https://t.me/${botName}?startapp`;
  return <Empty icon="user" title="Откройте приложение в Telegram" note="Вход нужен, чтобы предлагать поездки, бронировать места и писать водителям.">{link && <a className="button primary" href={link}>Открыть в Telegram</a>}</Empty>;
}

export function CityOptions({ id }) {
  return <datalist id={id}>{cities.map(city => <option key={city} value={city} />)}</datalist>;
}

export function SearchForm({ initial, onSearch, compact = false }) {
  const [criteria, setCriteria] = useState(initial);
  const [returnOpen, setReturnOpen] = useState(Boolean(initial.returnDay));
  const [error, setError] = useState('');
  const update = event => setCriteria(current => ({ ...current, [event.target.name]: event.target.value }));
  const fromCity = findCity(criteria.from);
  const toCity = findCity(criteria.to);
  const departureToday = today(fromCity?.zone);
  function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const day = fields.get('day');
    const returnDay = fields.get('returnDay') || '';
    const from = fromCity?.name || criteria.from.trim();
    const to = toCity?.name || criteria.to.trim();
    if (from.length < 2 || to.length < 2 || from.toLocaleLowerCase('ru') === to.toLocaleLowerCase('ru')) return setError('Укажите два разных пункта маршрута.');
    setError('');
    onSearch({ ...criteria, from, to, day: day || (compact || returnDay ? departureToday : ''), returnDay });
  }
  return <form className={`search-panel${compact ? ' search-panel-stacked' : ''}`} aria-label="Поиск поездок" onSubmit={submit}>
    <div className="search-fields">
      <div className="route-fields">
        <label className="search-field"><Icon name="circle" size={20} /><span><span className="field-kicker">Откуда</span><input name="from" value={criteria.from} onChange={update} placeholder="Город или место встречи" list="search-cities" required maxLength={100} autoComplete="off" /></span></label>
        <button className="swap" type="button" aria-label="Поменять города местами" onClick={() => setCriteria(current => ({ ...current, from: current.to, to: current.from }))}><Icon name="swap" size={17} /></button>
        <label className="search-field"><Icon name="pin" size={20} /><span><span className="field-kicker">Куда</span><input name="to" value={criteria.to} onChange={update} placeholder="Город или место высадки" list="search-cities" required maxLength={100} autoComplete="off" /></span></label>
      </div>
      <div className="travel-fields">
        <DateField label="Отправление" name="day" value={criteria.day} onChange={update} min={departureToday} placeholder={compact ? 'Сегодня' : 'Любая дата'} />
        {(!compact || returnOpen) && <DateField label="Обратно" name="returnDay" value={criteria.returnDay} onChange={update} min={criteria.day || today(toCity?.zone)} placeholder="Добавить" />}
        <label className="search-field passenger-field"><Icon name="user" size={20} /><span><span className="field-kicker">Пассажиры</span><select name="seats" value={criteria.seats} onChange={update}>{[1, 2, 3, 4].map(value => <option value={value} key={value}>{passengerTitle(value)}</option>)}</select></span><Icon name="down" size={15} /></label>
      </div>
      {compact && !returnOpen && <Button variant="quiet" className="return-toggle" onClick={() => setReturnOpen(true)}>Добавить обратную поездку</Button>}
      <Button type="submit" variant="primary" icon="search" className="search-submit">Поиск</Button>
    </div>
    <CityOptions id="search-cities" />
    {error && <p className="form-error" role="alert">{error}</p>}
  </form>;
}

function DateField({ label, name, value, onChange, min, placeholder }) {
  return <label className={`search-field date-field ${value ? 'has-date' : ''}`}><Icon name="calendar" size={20} /><span><span className="field-kicker">{label}</span><span className="date-wrap"><input type="date" name={name} defaultValue={value} onChange={onChange} min={min} /><span className="date-placeholder" aria-hidden="true">{placeholder}</span></span></span></label>;
}

export function Journey({ ride, detail = false }) {
  return <span className={`journey ${detail ? 'detail-journey' : ''}`}>
    <span className="journey-times"><strong>{ride.time}</strong><small>{duration(ride.duration)}</small><strong>{ride.arrival_time}</strong></span><span className="journey-line" aria-hidden="true"><i /><i /></span>
    <span className="journey-places"><strong>{ride.origin}</strong><small>{ride.pickup}</small><strong>{ride.destination}</strong><small>{ride.dropoff}</small></span>
  </span>;
}

export function RideCard({ ride, onOpen }) {
  return <article className="ride-card"><button type="button" className="ride-open" onClick={() => onOpen(ride.id)} aria-label={`${ride.origin} — ${ride.destination}, ${dateTitle(ride.day)}, ${ride.time}`}>
    <span className="ride-top"><span className="type-label"><Icon name={ride.mode === 'instant' ? 'bolt' : 'clock'} size={16} />{ride.mode === 'instant' ? 'Мгновенная бронь' : 'По заявке'}</span><span className="ride-date">{dateTitle(ride.day)}</span></span>
    <Journey ride={ride} />
    <span className="ride-bottom"><span className="driver-mini"><Avatar name={ride.driver} photo={ride.photo} /><span><strong>{ride.driver}</strong><small>{ride.rating_count ? <><Icon name="star" size={13} /> {ride.rating.toFixed(1)} ({ride.rating_count})</> : 'Новый водитель'}</small></span></span><span className="price"><strong>{money(ride.price)}</strong><small>за место</small></span></span>
  </button></article>;
}

export function Home({ criteria, onSearch, history, user }) {
  return <>
    <section className="home-top" aria-label="Найти попутку">
      <div className="home-intro"><div className="home-identity"><img src="/favicon.svg" alt="" width="33" height="33" /><span>{user ? `Привет, ${user.name.split(/\s+/)[0]}!` : 'AlaUluCar'}</span></div><h1>Куда едем?</h1><p>Найдите попутку между городами России.</p></div>
      <SearchForm initial={criteria} onSearch={onSearch} compact />
    </section>
    <section className="content-section home-history" aria-label="История поиска">
      {history.length ? <><SectionTitle title="Недавние поиски" /><div className="stack">{history.map(item => <button key={`${item.from}|${item.to}`} className="route-card" type="button" onClick={() => {
        const current = today(findCity(item.from)?.zone);
        const day = item.day && item.day >= current ? item.day : current;
        onSearch({ ...item, day, returnDay: item.returnDay >= day ? item.returnDay : '' });
      }}><span className="route-icon mint"><Icon name="clock" size={22} /></span><span className="route-text"><strong>{item.from} → {item.to}</strong><small>{item.day ? `${dateTitle(item.day)} · ` : ''}{passengerTitle(Number(item.seats))}</small></span><Icon name="chevron" size={17} /></button>)}</div></> : <div className="history-empty"><span className="history-symbol"><Icon name="search" size={42} /></span><h2>Начать поиск</h2><p>Здесь появятся ваши недавние маршруты.</p></div>}
      <Button variant="quiet" className="browse-button" onClick={() => onSearch(blankSearch)}>Все поездки</Button>
    </section>
  </>;
}

export function Modal({ title, children, onClose, onSubmit, submitText, danger }) {
  const dialog = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { const element = dialog.current; element.showModal(); return () => element.close(); }, []);
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try { await onSubmit(Object.fromEntries(new FormData(event.currentTarget))); onClose(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <dialog ref={dialog} className="dialog" aria-labelledby="dialog-title" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}><form onSubmit={submit}>
    <div className="dialog-top"><h2 id="dialog-title">{title}</h2><button type="button" className="icon-button" onClick={onClose} disabled={busy} aria-label="Закрыть"><Icon name="close" size={19} /></button></div>
    {children}{error && <p className="dialog-error" role="alert">{error}</p>}
    <div className="actions"><Button onClick={onClose} disabled={busy}>Назад</Button><Button type="submit" variant={danger ? 'destructive' : 'primary'} disabled={busy}>{submitText}</Button></div>
  </form></dialog>;
}
