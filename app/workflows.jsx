import { useEffect, useRef, useState } from 'react';
import { findCity } from '../lib/cities.js';
import { hasCoordinates, readStoredList, saveStoredList } from '../lib/places.js';
import { Icon } from './icons.jsx';
import { PlacePicker, savedPlacesKey } from './place-picker.jsx';
import { Avatar, Button, Empty, Journey, PageTitle, dateTitle, duration, money, seatsTitle, statuses, today } from './ui.jsx';

export function RideDetail({ ride, initialSeats, back, user, onBook, onMessage, onTrips, onLogin }) {
  const [seats, setSeats] = useState(Math.min(Number(initialSeats), Math.max(1, ride.available)));
  const book = ride.open && !ride.mine && !ride.booking && ride.available > 0;
  const currentSeats = Math.min(seats, Math.max(1, ride.available));
  const mapPoints = [['pickup', 'Посадка на карте'], ['dropoff', 'Высадка на карте']].flatMap(([kind, label]) => {
    const point = { lat: ride[`${kind}_lat`], lon: ride[`${kind}_lon`] };
    return hasCoordinates(point) ? [{ ...point, label }] : [];
  });
  return <>
    <PageTitle title={<Route ride={ride} />} subtitle={`${dateTitle(ride.day)} · ${duration(ride.duration)}`} back={back}><span className="type-label"><Icon name="car" size={17} /> Попутка</span></PageTitle>
    <div className="detail-layout"><div className="stack">
      <section className="surface detail-section"><h2>Маршрут</h2><Journey ride={ride} detail />
        {mapPoints.length > 0 && <div className="actions">{mapPoints.map(({ lat, lon, label }) => <a className="button secondary map-link" key={label} target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}`}>{label}</a>)}</div>}
        {ride.origin_zone !== ride.destination_zone && <p className="info-line"><Icon name="clock" size={18} /> Время указано по местному времени каждого города.</p>}
        {ride.day !== ride.arrival_day && <p className="info-line"><Icon name="calendar" size={18} /> Прибытие · {dateTitle(ride.arrival_day)}</p>}
        {ride.stops && <p className="info-line"><Icon name="pin" size={18} /> Остановки по пути: {ride.stops}</p>}
      </section>
      <section className="surface detail-section"><h2>Водитель</h2><div className="driver-detail"><Avatar name={ride.driver} photo={ride.photo} large /><div><strong>{ride.driver}</strong><p>{ride.rating_count ? <><Icon name="star" size={16} /> {ride.rating.toFixed(1)} · оценок {ride.rating_count}</> : 'Новый водитель'}</p></div></div>
        <p className="info-line"><Icon name="car" size={19} /> {ride.vehicle}</p>{ride.note && <p className="ride-note">{ride.note}</p>}
        {ride.open && !ride.mine && <Button icon="chat" onClick={user ? onMessage : onLogin}>Написать водителю</Button>}
      </section>
      {ride.reviews.length > 0 && <section className="surface detail-section"><h2>Отзывы о водителе</h2>{ride.reviews.map((review, index) => <div className="review" key={index}><strong>{review.name}</strong><span>★ {review.stars}/5</span>{review.comment && <p>{review.comment}</p>}</div>)}</section>}
    </div><aside className="surface booking-panel">
      <span className="type-label"><Icon name={ride.mode === 'instant' ? 'bolt' : 'clock'} size={16} /> {ride.mode === 'instant' ? 'Мгновенная бронь' : 'Подтверждает водитель'}</span>
      <div className="detail-price">{money(ride.price)} <small>за место</small></div>
      <p>{ride.cancelled ? 'Поездка отменена' : ride.open ? `Свободно: ${seatsTitle(ride.available)}` : 'Бронирование закрыто'}</p>
      {book && <form onSubmit={event => { event.preventDefault(); if (user) onBook(currentSeats); else onLogin(); }}>
        <label className="form-field">Места<select value={currentSeats} onChange={event => setSeats(Number(event.target.value))}>{Array.from({ length: ride.available }, (_, index) => index + 1).map(count => <option value={count} key={count}>{seatsTitle(count)}</option>)}</select></label>
        <div className="total"><span>Итого</span><strong>{money(currentSeats * ride.price)}</strong></div><Button type="submit" variant="primary" className="wide">{ride.mode === 'instant' ? 'Забронировать' : 'Отправить заявку'}</Button>
      </form>}
      {ride.booking && <><p><Status value={ride.booking.status} /> · {seatsTitle(ride.booking.seats)}</p><Button onClick={onTrips}>Мои поездки</Button></>}
      {book && <p className="demo-note"><Icon name="info" size={17} /> Об оплате договоритесь с водителем в чате.</p>}
    </aside></div>
  </>;
}

export function Route({ ride }) {
  return <>{ride.origin} <span className="route-arrow" aria-label="в">→</span> {ride.destination}</>;
}

function Status({ value }) {
  return <span className={`status${statuses[value] ? ` ${value}` : ''}`}>{statuses[value] || value}</span>;
}

const steps = ['Посадка', 'Высадка', 'Время', 'Условия', 'Проверка'];
const prompts = { 2: 'Когда вы выезжаете?', 3: 'Сколько мест вы предлагаете?', 4: 'Проверьте поездку' };

export function Publish({ onPublish, back, request, geocoding }) {
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState({ seats: '1', mode: 'instant' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const heading = useRef(null);
  const publication = useRef(null);
  const form = useRef(null);
  const field = (name, label, type = 'text', options = {}) => <label className="form-field">{label}<input name={name} type={type} {...(type === 'date' || type === 'time' ? { defaultValue: draft[name] || '' } : { value: draft[name] || '', onChange: edit })} {...options} /></label>;
  const edit = event => setDraft(current => ({ ...current, [event.target.name]: event.target.value }));
  useEffect(() => { if (step >= 2) heading.current?.focus(); }, [step]);
  function previous() {
    setError('');
    if (form.current) {
      const values = Object.fromEntries(new FormData(form.current));
      setDraft(current => ({ ...current, ...values }));
    }
    if (step === 0) back?.();
    else setStep(step - 1);
  }
  function selectPlace(place) {
    const kind = step === 0 ? 'pickup' : 'dropoff';
    const town = step === 0 ? 'origin' : 'destination';
    const point = hasCoordinates(place) ? { lat: place.lat, lon: place.lon } : null;
    const recent = readStoredList(savedPlacesKey).filter(item => item.city !== place.city || item.address !== place.address);
    saveStoredList(savedPlacesKey, [place, ...recent].slice(0, 6));
    setDraft(current => ({ ...current, [town]: place.city, [kind]: place.address, [`${kind}Point`]: point }));
    setStep(step + 1);
    window.scrollTo(0, 0);
  }
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setError('');
    const origin = findCity(draft.origin);
    const destination = findCity(draft.destination);
    if (!origin || !destination || origin.name === destination.name) return setError('Выберите два разных города маршрута.');
    if (step < 4) {
      const values = Object.fromEntries(new FormData(event.currentTarget));
      setDraft(current => ({ ...current, ...values }));
      setStep(step + 1);
      return;
    }
    setBusy(true);
    try {
      const payload = { ...draft, origin: origin.name, destination: destination.name, price: Math.round(Number(draft.price) * 100) };
      const signature = JSON.stringify(payload);
      if (publication.current?.signature !== signature) publication.current = { signature, key: crypto.randomUUID() };
      await onPublish({ ...payload, key: publication.current.key });
    }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  if (step < 2) {
    const kind = step === 0 ? 'pickup' : 'dropoff';
    const city = step === 0 ? draft.origin : draft.destination;
    const skipped = step === 0 ? draft.destination : draft.origin;
    const initial = city ? { city, address: draft[kind], ...draft[`${kind}Point`] } : null;
    return <PlacePicker key={kind} kind={kind} initial={initial} skipCity={skipped} geocoding={geocoding} request={request} onBack={step || back ? previous : undefined} onAccept={selectPlace} />;
  }
  return <div className="narrow"><PageTitle title="Предложить поездку" back={previous} />
    <form ref={form} className="surface wizard" onSubmit={submit}>
      <ol className="steps">{steps.map((name, index) => <li key={name} className={index <= step ? 'complete' : ''} aria-current={index === step ? 'step' : undefined}><span>{index < step ? <Icon name="check" size={15} /> : index + 1}</span>{name}</li>)}</ol>
      <h2 ref={heading} tabIndex={-1}>{prompts[step]}</h2>
      {step === 2 && <><div className="form-grid">
        {field('day', 'Дата отправления', 'date', { required: true, min: today(findCity(draft.origin)?.zone) })}
        {field('time', `Время отправления (${findCity(draft.origin)?.name || 'местное время'})`, 'time', { required: true })}
        {field('duration', 'Время в пути, минут', 'number', { required: true, min: 5, max: 1440 })}
        {field('vehicle', 'Автомобиль', 'text', { required: true, maxLength: 80, placeholder: 'Например, белая Lada Vesta' })}
      </div>{field('stops', 'Остановки по пути (необязательно)', 'text', { maxLength: 200 })}</>}
      {step === 3 && <><div className="form-grid">
        {field('seats', 'Свободные места', 'number', { required: true, min: 1, max: 4 })}
        {field('price', 'Цена за место, ₽', 'number', { required: true, min: 0, max: 50000, step: '0.01' })}
      </div><fieldset className="booking-options"><legend>Как подтверждать брони</legend>
        {[['instant', 'Сразу', 'Пассажиры бронируют свободные места без ожидания.'], ['request', 'Вручную', 'Вы сами принимаете или отклоняете заявки.']].map(([value, title, note]) => <label className="option-card" key={value}><input type="radio" name="mode" value={value} checked={draft.mode === value} onChange={edit} /><span><strong>{title}</strong><small>{note}</small></span></label>)}
      </fieldset><label className="form-field">Комментарий для пассажиров (необязательно)<textarea name="note" maxLength={600} rows={4} value={draft.note || ''} onChange={edit} /></label></>}
      {step === 4 && <div className="review-summary"><h3><Route ride={draft} /></h3><p>{dateTitle(draft.day)} · {draft.time} · {duration(Number(draft.duration))}</p><dl>
        <dt>Встреча</dt><dd>{draft.pickup}</dd><dt>Высадка</dt><dd>{draft.dropoff}</dd><dt>Места и цена</dt><dd>{seatsTitle(Number(draft.seats))} · {money(Math.round(Number(draft.price) * 100))} за место</dd><dt>Автомобиль</dt><dd>{draft.vehicle}</dd><dt>Бронирование</dt><dd>{draft.mode === 'instant' ? 'Мгновенное' : 'По заявке'}</dd>
        {draft.stops && <><dt>Остановки</dt><dd>{draft.stops}</dd></>}{draft.note && <><dt>Комментарий</dt><dd>{draft.note}</dd></>}
      </dl></div>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="wizard-footer"><Button disabled={busy} onClick={previous}>Назад</Button><Button type="submit" variant="primary" disabled={busy}>{step === 4 ? busy ? 'Публикуем…' : 'Опубликовать' : 'Продолжить'}</Button></div>
    </form>
  </div>;
}

function tripPeriod(trip, booking) {
  if (booking) {
    if (['cancelled', 'declined'].includes(trip.status)) return 'cancelled';
    return trip.finished || (trip.status === 'pending' && !trip.can_cancel) ? 'past' : 'upcoming';
  }
  return trip.cancelled ? 'cancelled' : trip.finished ? 'past' : 'upcoming';
}

function TripCard({ trip, booking, onOpen, action }) {
  const status = booking ? trip.status === 'pending' && !trip.can_cancel ? 'Заявка истекла' : trip.status : trip.cancelled ? 'cancelled' : trip.open ? 'Опубликована' : trip.finished ? 'Завершена' : 'В пути';
  return <article className="surface trip-card">
      <div className="trip-heading"><div><h2><Route ride={trip} /></h2><p>{dateTitle(trip.day)} · {trip.time} · {booking ? `${seatsTitle(trip.seats)} · ${money(trip.price * trip.seats)}` : `Свободно: ${trip.available} из ${trip.capacity}`}</p></div><Status value={status} /></div>
      {!booking && trip.bookings.length > 0 && <div className="request-list"><h3>Пассажиры</h3>{trip.bookings.map(item => <div className="request" key={item.id}><div><strong>{item.name}</strong><small>{seatsTitle(item.seats)} · {statuses[item.status]}</small></div>
        {trip.open && item.status === 'pending' && <div className="actions"><Button icon="check" onClick={() => action('accept', item.id)}>Принять</Button><Button variant="quiet danger" onClick={() => action('decline', item.id)}>Отклонить</Button></div>}
      </div>)}</div>}
      <div className="actions"><Button onClick={() => onOpen(booking ? trip.ride_id : trip.id)}>Открыть поездку</Button>
        {booking && trip.can_cancel && <Button variant="quiet danger" onClick={() => action('cancelBooking', trip.id)}>Отменить бронь</Button>}
        {booking && trip.can_review && <Button variant="quiet" icon="star" onClick={() => action('review', trip.id)}>Оценить водителя</Button>}
        {!booking && trip.open && <Button variant="quiet danger" onClick={() => action('cancelRide', trip.id)}>Отменить поездку</Button>}
      </div>
    </article>;
}

const periods = [['upcoming', 'Предстоящие', 'предстоящих'], ['past', 'Прошедшие', 'прошедших'], ['cancelled', 'Отменённые', 'отменённых']];

export function Trips({ data, tab, setTab, onOpen, onBrowse, action, back }) {
  const bookings = data.bookings.filter(trip => tripPeriod(trip, true) === tab);
  const offers = data.offers.filter(trip => tripPeriod(trip, false) === tab);
  const emptyTitle = `У вас нет ${periods.find(([value]) => value === tab)[2]} поездок`;
  return <div className="narrow"><PageTitle title="Ваши поездки" back={back} />
    <div className="trip-filters" role="group" aria-label="Статус поездки">{periods.map(([value, label]) => <Button key={value} aria-pressed={tab === value} variant={tab === value ? 'secondary' : 'quiet'} onClick={() => setTab(value)}>{label}</Button>)}</div>
    {offers.length > 0 && <section className="trip-group stack" aria-label="Вы водитель"><h2>Вы водитель</h2>{offers.map(trip => <TripCard key={trip.id} trip={trip} onOpen={onOpen} action={action} />)}</section>}
    {bookings.length > 0 && <section className="trip-group stack" aria-label="Вы пассажир"><h2>Вы пассажир</h2>{bookings.map(trip => <TripCard key={trip.id} trip={trip} booking onOpen={onOpen} action={action} />)}</section>}
    {!bookings.length && !offers.length && <div className="trip-empty"><span className="history-symbol"><Icon name="ticket" size={44} /></span><h2>{emptyTitle}</h2><Button variant="primary" onClick={onBrowse}>Найти поездку</Button></div>}
  </div>;
}

export function Inbox({ chats, onOpen, back }) {
  return <div className="narrow"><PageTitle title="Входящие" back={back} /><div className="stack">
    {chats.length ? chats.map(chat => <button key={chat.id} type="button" className="route-card conversation-link" onClick={() => onOpen(chat.id)}><Avatar name={chat.other} /><span className="route-text"><strong>{chat.other} <small><Route ride={chat} /></small></strong><small>{chat.latest || 'Начните переписку'}</small></span><Icon name="chevron" size={17} /></button>) : <Empty icon="chat" title="Здесь будут ваши сообщения" note="Чтобы связаться с водителем, откройте поездку и нажмите «Написать водителю»." />}
  </div></div>;
}

export function Conversation({ chat, onSend, back }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const log = useRef(null);
  const lastId = chat.messages.at(-1)?.id;
  useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight; }, [lastId]);
  async function send(event) {
    event.preventDefault();
    if (!text.trim() || busy) return;
    const message = text.trim();
    setError('');
    setBusy(true);
    try { await onSend(message); setText(current => current.trim() === message ? '' : current); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <div className="narrow"><PageTitle title={chat.other} subtitle={<Route ride={chat} />} back={back} /><div className="surface chat">
    <div ref={log} className="messages" role="log" aria-label="Сообщения">{chat.messages.length ? chat.messages.map(message => <div key={message.id} className={`message ${message.mine ? 'mine' : ''}`}><p>{message.body}</p></div>) : <p className="chat-empty">Напишите первое сообщение.</p>}</div>
    {error && <p role="alert" className="form-error">{error}</p>}
    <form onSubmit={send} className="message-form"><label className="sr-only" htmlFor="message">Сообщение</label><input id="message" value={text} onChange={event => setText(event.target.value)} placeholder="Напишите сообщение" maxLength={1500} required autoComplete="off" /><Button type="submit" variant="primary" icon="send" disabled={busy} aria-label="Отправить сообщение" /></form>
  </div></div>;
}
