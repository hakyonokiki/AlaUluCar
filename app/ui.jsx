import { useEffect, useRef, useState } from 'react';
import { cities, findCity, popularRoutes } from '../lib/cities.js';
import { Icon } from './icons.jsx';

const rubles = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 2, minimumFractionDigits: 0 });
const calendar = new Intl.DateTimeFormat('ru-RU', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const plural = new Intl.PluralRules('ru-RU');
const defaultZone = 'Europe/Moscow';
export const money = value => rubles.format(value / 100);
export const dateTitle = value => value ? calendar.format(new Date(`${value}T12:00:00Z`)) : 'Любая дата';
export const seatsTitle = value => `${value} ${{ one: 'место', few: 'места', many: 'мест', other: 'места' }[plural.select(value)]}`;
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

export function Header({ page, user, go }) {
  const pages = [['home', 'Поиск', 'search'], ['publish', 'Предложить', 'plus'], ['trips', 'Мои поездки', 'ticket'], ['inbox', 'Сообщения', 'chat']];
  const active = { results: 'home', detail: 'home', conversation: 'inbox' }[page] || page;
  const buttons = pages.map(([key, label, glyph]) => <button key={key} type="button" aria-current={active === key ? 'page' : undefined} className={`nav-link ${active === key ? 'selected' : ''}`} onClick={() => go(key)}><Icon name={glyph} size={19} /><span>{label}</span></button>);
  return <>
    <header className="app-header"><div className="header-inner">
      <button className="brand" type="button" onClick={() => go('home')} aria-label="AlaUluCar — на главную"><img src="/favicon.svg" alt="" width="37" height="37" /><span>AlaUluCar</span></button>
      <nav className="desktop-nav" aria-label="Основное меню">{buttons}</nav>
      <div className="header-actions"><span className="market">Россия · ₽</span><button type="button" className={`profile-button ${active === 'profile' ? 'selected' : ''}`} aria-label="Профиль" onClick={() => go('profile')}>{user ? <Avatar name={user.name} photo={user.photo} /> : <Icon name="user" size={20} />}</button></div>
    </div></header>
    <nav className="mobile-nav" aria-label="Основное меню">{buttons}</nav>
  </>;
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

export function SearchForm({ initial, onSearch }) {
  const [criteria, setCriteria] = useState(initial);
  const [error, setError] = useState('');
  const update = event => setCriteria(current => ({ ...current, [event.target.name]: event.target.value }));
  const fromCity = findCity(criteria.from);
  const toCity = findCity(criteria.to);
  function submit(event) {
    event.preventDefault();
    if (!fromCity || !toCity || fromCity.name === toCity.name) return setError('Выберите два разных города из списка.');
    if (criteria.returnDay && !criteria.day) return setError('Для поездки туда и обратно укажите дату отправления.');
    setError('');
    onSearch({ ...criteria, from: fromCity.name, to: toCity.name });
  }
  return <form className="search-panel" aria-label="Поиск поездок" onSubmit={submit}>
    <div className="search-fields">
      <div className="route-fields">
        <label className="search-field"><Icon name="circle" size={20} /><span><span className="field-kicker">Откуда</span><input name="from" value={criteria.from} onChange={update} placeholder="Москва" list="search-cities" required maxLength={100} autoComplete="off" /></span></label>
        <button className="swap" type="button" aria-label="Поменять города местами" onClick={() => setCriteria(current => ({ ...current, from: current.to, to: current.from }))}><Icon name="swap" size={17} /></button>
        <label className="search-field"><Icon name="pin" size={20} /><span><span className="field-kicker">Куда</span><input name="to" value={criteria.to} onChange={update} placeholder="Казань" list="search-cities" required maxLength={100} autoComplete="off" /></span></label>
      </div>
      <div className="travel-fields">
        <DateField label="Туда" name="day" value={criteria.day} onChange={update} min={today(fromCity?.zone)} />
        <DateField label="Обратно" name="returnDay" value={criteria.returnDay} onChange={update} min={criteria.day || today(toCity?.zone)} />
        <label className="search-field passenger-field"><Icon name="user" size={20} /><span><span className="field-kicker">Пассажиры</span><select name="seats" value={criteria.seats} onChange={update}>{[1, 2, 3, 4].map(value => <option value={value} key={value}>{seatsTitle(value)}</option>)}</select></span><Icon name="down" size={15} /></label>
      </div>
      <Button type="submit" variant="primary" icon="search" className="search-submit">Найти поездки</Button>
    </div>
    <CityOptions id="search-cities" />
    {error && <p className="form-error" role="alert">{error}</p>}
  </form>;
}

function DateField({ label, name, value, onChange, min }) {
  return <label className={`search-field date-field ${value ? 'has-date' : ''}`}><Icon name="calendar" size={20} /><span><span className="field-kicker">{label}</span><span className="date-wrap"><input type="date" name={name} value={value} onChange={onChange} min={min} /><span className="date-placeholder" aria-hidden="true">{name === 'day' ? 'Любая дата' : 'Добавить'}</span></span></span></label>;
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

export function Home({ criteria, onSearch, onOpen, featured, onPublish }) {
  const seen = new Set();
  const rides = (featured.data?.rides || []).filter(ride => {
    const route = `${ride.origin}/${ride.destination}`;
    if (seen.has(route)) return false;
    seen.add(route);
    return true;
  }).slice(0, 3);
  return <>
    <section className="home-top" aria-label="Найти попутку"><div className="hero"><div className="hero-content"><span className="hero-marker" aria-hidden="true"><Icon name="route" size={18} /></span><h1>По пути<br /><span>вместе.</span></h1><p>Найдите попутку по России или предложите свободные места в своей машине.</p></div></div><SearchForm initial={criteria} onSearch={onSearch} /></section>
    <section className="content-section"><SectionTitle title="Направления" /><div className="route-grid">{popularRoutes.map(([from, to, tone]) => <button key={from + to} className="route-card" type="button" onClick={() => onSearch({ ...blankSearch, from, to })}><span className={`route-icon ${tone}`}><Icon name="route" size={22} /></span><span className="route-text"><strong>{from} <span className="route-arrow" aria-hidden="true">→</span> {to}</strong><small>Найти попутку</small></span><Icon name="chevron" size={17} /></button>)}</div></section>
    <section className="content-section upcoming"><SectionTitle title="Ближайшие поездки"><Button variant="quiet" className="browse-button" onClick={() => onSearch(blankSearch)}>Все поездки</Button></SectionTitle>
      {featured.error ? <p className="form-error" role="alert">{featured.error}</p> : !featured.data ? <p className="loader" role="status">Загружаем поездки…</p> : rides.length ? <div className="ride-grid">{rides.map(ride => <RideCard key={ride.id} ride={ride} onOpen={onOpen} />)}</div> : <Empty title="Пока нет опубликованных поездок" note="Если едете на машине, предложите свободные места."><Button icon="plus" onClick={onPublish}>Предложить поездку</Button></Empty>}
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
