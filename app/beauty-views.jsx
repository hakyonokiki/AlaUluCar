'use client';

import { useState } from 'react';
import { MetroFilterFields, PickerField } from './pickers.jsx';
import { useAction } from './use-action.js';
import { Icon } from './icons.jsx';
import { useApiResource } from './use-api-resource.js';
import { Avatar, Brand, Empty, ErrorNotice, Experience, Field, formatDate, Heading, LinkButton, Loading, money, Rating, ShiftCard, Station, statusText } from './beauty-ui.jsx';

export function Welcome({ choose, browse }) {
  return <section className="welcome" aria-label="Выбор роли в AlaUlu">
    <div className="welcome-brand"><Brand /></div>
    <div className="role-cards">
      <button className="role-card" type="button" onClick={() => choose('master')}>
        <span className="role-icon"><Icon name="sparkles" size={34} /></span>
        <span><strong>Я мастер</strong><small>Ищу смену в салоне</small></span>
      </button>
      <button className="role-card" type="button" onClick={() => choose('salon')}>
        <span className="role-icon"><Icon name="salon" size={34} /></span>
        <span><strong>У меня салон</strong><small>Ищу мастеров на смену</small></span>
      </button>
    </div>
    <LinkButton onClick={browse} icon="search">Посмотреть смены</LinkButton>
  </section>;
}

export function Login({ botName, launchError, ready, retry }) {
  return <Empty icon="user" title="Войдите через Telegram">
    <p>{ready ? 'Откройте Mini App через меню бота AlaUlu, чтобы создать профиль и работать со сменами.' : 'Подключаем Telegram…'}</p>
    <ErrorNotice message={launchError} />
    {retry && <LinkButton onClick={retry}>Повторить подключение</LinkButton>}
    {botName && ready && <a className="button primary" href={`https://t.me/${encodeURIComponent(botName.replace(/^@/, ''))}`}>Открыть бота</a>}
  </Empty>;
}

export function Discover({ api, revision, openShift, filters, setFilters, publish, onPick }) {
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
  const suffix = query.size ? `?${query}` : '';
  const result = useApiResource(api, `shifts${suffix}`, revision);
  const [extra, setExtra] = useState(null);
  const items = [...(result.data?.shifts || []), ...(extra?.suffix === suffix && extra.base === result.data ? extra.items : [])];
  const next = extra?.suffix === suffix && extra.base === result.data ? extra.next : result.data?.nextOffset;
  const more = useAction(async () => {
    const search = new URLSearchParams(query);
    search.set('offset', next);
    const page = await result.get(`shifts?${search}`);
    setExtra({ suffix, base: result.data, items: items.slice(result.data.shifts.length).concat(page.shifts), next: page.nextOffset });
  });
  return <>
    <header className="discover-heading"><h1>Смены</h1><span>Москва</span></header>
    <div className="filters" aria-label="Фильтры смен">
      <MetroFilterFields value={filters} onPick={onPick} onChange={value => setFilters({ ...filters, ...value })} optional />
      <PickerField title="Дата смены" value={filters.day ? formatDate(filters.day) : 'Любая дата'} icon="calendar"
        onClick={() => onPick({ kind: 'date', value: filters.day, optional: true, onSelect: day => setFilters({ ...filters, day }) })} />
    </div>
    <div className="section-heading"><h2>Доступные смены</h2>{query.size > 0 && <LinkButton onClick={() => setFilters({ line: '', station: '', day: '' })}>Сбросить фильтры</LinkButton>}</div>
    {result.loading ? <Loading /> : result.error ? <ErrorNotice message={result.error} /> : items.length ? <div className="shift-grid">{items.map(shift => <ShiftCard key={shift.id} shift={shift} onClick={() => openShift(shift.id)} />)}</div> : (
      <Empty title={query.size ? 'По этим параметрам смен нет' : 'Открытых смен пока нет'} icon="train">
        <p>{query.size ? 'Попробуйте выбрать другую станцию или дату.' : 'Здесь появятся смены, когда салоны их опубликуют.'}</p>
        {publish && <button className="button secondary" type="button" onClick={publish}>Опубликовать смену</button>}
      </Empty>
    )}
    <ErrorNotice message={more.error} />
    {next != null && <button className="button secondary more" type="button" disabled={more.busy} onClick={more.run}>{more.busy ? 'Загружаем…' : 'Показать ещё'}</button>}
  </>;
}

function submit(event, action) {
  event.preventDefault();
  action(Object.fromEntries(new FormData(event.currentTarget)));
}

export function Publish({ api, profile, onDone, onPick }) {
  const [metro, setMetro] = useState({ line: '', station: '' });
  const [day, setDay] = useState('');
  const [key] = useState(() => globalThis.crypto?.randomUUID?.());
  const sending = useAction(async input => {
    if (!metro.station) throw new Error('Выберите станцию метро.');
    if (!day) throw new Error('Выберите дату смены.');
    const shift = await api('shifts', { ...input, key, day, station: metro.station });
    onDone(shift);
  });
  return <div className="form-page">
    <Heading title="Новая смена" eyebrow={profile.name}>Укажите, когда и какой мастер вам нужен.</Heading>
    <form className="panel form-panel" onSubmit={event => submit(event, sending.run)}>
      <Field name="title" label="Название смены" placeholder="Например, мастер маникюра" required minLength={3} maxLength={110} />
      <div className="form-grid">
        <MetroFilterFields value={metro} onPick={onPick} onChange={setMetro} />
        <Field name="address" label="Адрес в Москве" defaultValue={profile.address} required minLength={3} maxLength={200} />
        <PickerField title="Дата смены" value={day ? formatDate(day) : 'Выбрать дату'} icon="calendar" onClick={() => onPick({ kind: 'date', value: day, onSelect: setDay })} />
        <Field name="start" label="Начало" type="time" required defaultValue="10:00" />
        <Field name="end" label="Окончание" type="time" required defaultValue="18:00" />
        <Field name="pay" label="Оплата за смену, ₽" type="number" min="0" max="1000000" placeholder="По договорённости" />
        <Field name="capacity" label="Сколько мастеров нужно" type="number" min="1" max="20" defaultValue="1" required />
      </div>
      <Field name="description" label="Описание смены" multiline required minLength={3} maxLength={1500} placeholder="Какая работа предстоит и что есть на месте" />
      <Field name="requirements" label="Требования к мастеру" multiline required minLength={2} maxLength={800} placeholder="Навыки, стаж или инструменты" />
      <ErrorNotice message={sending.error} />
      <button className="button primary" disabled={sending.busy}>{sending.busy ? 'Публикуем…' : 'Опубликовать смену'}</button>
    </form>
  </div>;
}

export function ShiftDetail({ shift, profile, openProfile, apply, register, work }) {
  const action = useAction(apply);
  const application = shift.application;
  return <section className="detail-page">
    <div className="panel details shift-detail">
      <div className="card-top"><Station id={shift.station_id} />{shift.pay != null && <strong className="payment">{money(shift.pay)}</strong>}</div>
      <h1>{shift.title}</h1>
      <p className="with-icon"><Icon name="calendar" size={20} />{formatDate(shift.day)} · {shift.start_time}–{shift.end_time}</p>
      <p className="with-icon"><Icon name="pin" size={20} />{shift.address}</p>
      <button type="button" className="person-link" onClick={() => openProfile(shift.salon_id)}><Avatar name={shift.salon} src={shift.photo} /><span><strong>{shift.salon}</strong><Rating value={shift.rating} count={shift.review_count} /></span><Icon name="chevron" size={19} /></button>
      <h2>О смене</h2><p className="multiline">{shift.description}</p>
      <h2>Требования к мастеру</h2><p className="multiline">{shift.requirements}</p>
      <p className="muted small">{shift.cancelled ? 'Смена отменена' : shift.finished ? 'Смена завершена' : shift.available > 0 ? `Свободных мест · ${shift.available}` : 'Все места заняты'}</p>
      <ErrorNotice message={action.error} />
      {shift.mine ? <button type="button" className="button secondary" onClick={work}>Перейти к откликам</button> :
        application && ['pending', 'confirmed'].includes(application.status) ? <div className="inline-actions"><span className={`status ${application.status}`}>{statusText[application.status]}</span><LinkButton onClick={work}>Мои смены</LinkButton></div> :
          profile?.role !== 'salon' && shift.open && shift.available > 0 && <button type="button" className="button primary" disabled={action.busy} onClick={profile ? action.run : register}>{action.busy ? 'Отправляем…' : 'Я выйду'}</button>}
    </div>
  </section>;
}

function ReviewForm({ onSave }) {
  const [stars, setStars] = useState(5);
  return <form className="review-form" onSubmit={event => { event.preventDefault(); onSave({ ...Object.fromEntries(new FormData(event.currentTarget)), stars }); }}>
    <div className="star-picker" role="group" aria-label="Оценка">
      {[1, 2, 3, 4, 5].map(value => <button type="button" key={value} aria-label={`Оценка ${value} из 5`} aria-pressed={stars === value} className={value <= stars ? 'filled' : ''} onClick={() => setStars(value)}><Icon name="star" size={24} /></button>)}
    </div>
    <Field name="comment" label="Отзыв" multiline required maxLength={600} />
    <button className="button secondary">Опубликовать отзыв</button>
  </form>;
}

function ApplicationControls({ applicant, open, salon, answer, available }) {
  const [review, setReview] = useState(false);
  const action = useAction(async ({ name, data }) => {
    await answer(applicant.id, name, data);
    if (name === 'review') setReview(false);
  });
  return <>
    <div className="inline-actions"><span className={`status ${applicant.status}`}>{statusText[applicant.status]}</span>
      {open && salon && applicant.status === 'pending' && <>
        <button type="button" className="button primary compact" disabled={action.busy || available <= 0} onClick={() => action.run({ name: 'accept' })}>Подтвердить</button>
        <button type="button" className="button secondary compact" disabled={action.busy} onClick={() => action.run({ name: 'decline' })}>Отклонить</button>
      </>}
      {open && !salon && ['pending', 'confirmed'].includes(applicant.status) && <LinkButton disabled={action.busy} onClick={() => { if (window.confirm('Отменить ваш отклик на смену?')) action.run({ name: 'cancel' }); }}>Отменить отклик</LinkButton>}
      {applicant.can_review && <LinkButton disabled={action.busy} onClick={() => setReview(!review)}>{review ? 'Закрыть форму' : 'Оставить отзыв'}</LinkButton>}
    </div>
    {review && applicant.can_review && <ReviewForm onSave={data => action.run({ name: 'review', data })} />}
    <ErrorNotice message={action.error} />
  </>;
}

function WorkItem({ shift, salon, openShift, openProfile, answer, cancelShift }) {
  const cancellation = useAction(() => cancelShift(shift.id));
  return <article className="panel work-item">
    <ShiftCard shift={shift} onClick={() => openShift(shift.id)} />
    {salon ? <>
      {shift.open && <LinkButton disabled={cancellation.busy} onClick={() => { if (window.confirm('Отменить смену и все активные отклики?')) cancellation.run(); }}>Отменить смену</LinkButton>}
      <ErrorNotice message={cancellation.error} />
      <h3>Отклики{shift.applications.length > 0 && ` · ${shift.applications.length}`}</h3>
      {shift.applications.length ? shift.applications.map(candidate => <div key={candidate.id} className="candidate">
        <button type="button" className="person-link" onClick={() => openProfile(candidate.master_id)}><Avatar name={candidate.name} src={candidate.photo} />
          <span><strong>{candidate.name}</strong><span className="small muted">{candidate.skills}</span></span><Icon name="chevron" size={18} /></button>
        <div className="inline-actions"><Experience years={candidate.experience} /><Rating value={candidate.rating} count={candidate.review_count} /></div>
        <ApplicationControls applicant={candidate} open={shift.open} salon answer={answer} available={shift.available} />
      </div>) : <p className="muted">Откликов пока нет.</p>}
    </> : <ApplicationControls applicant={{ id: shift.application_id, status: shift.status, can_review: shift.can_review }} open={shift.open} answer={answer} />}
  </article>;
}

export function Work({ result, profile, openShift, openProfile, publish, browse, answer, cancelShift }) {
  const [tab, setTab] = useState('current');
  const salon = profile.role === 'salon';
  const shifts = (result.data || []).filter(shift => {
    const cancelled = shift.cancelled || ['cancelled', 'declined'].includes(shift.status);
    return tab === 'cancelled' ? cancelled : !cancelled && (tab === 'past' ? shift.finished : !shift.finished);
  });
  return <>
    <Heading title="Мои смены">{salon ? 'Публикации и отклики мастеров' : 'Ваши отклики и подтверждённые выходы'}</Heading>
    <div className="tabs" role="group" aria-label="Статус смен">
      {[['current', 'Предстоящие'], ['past', 'Завершённые'], ['cancelled', 'Отменённые']].map(([id, label]) =>
        <button type="button" aria-pressed={tab === id} key={id} onClick={() => setTab(id)}>{label}</button>)}
    </div>
    {result.loading ? <Loading /> : result.error ? <ErrorNotice message={result.error} /> : shifts.length ? (
      <div className="work-list">{shifts.map(shift => <WorkItem key={shift.id} shift={shift} salon={salon} openShift={openShift} openProfile={openProfile} answer={answer} cancelShift={cancelShift} />)}</div>
    ) : <Empty title={{ current: 'Предстоящих смен пока нет', past: 'Завершённых смен пока нет', cancelled: 'Отменённых смен пока нет' }[tab]}>
      {tab === 'current' && <button type="button" className="button secondary" onClick={salon ? publish : browse}>{salon ? 'Опубликовать смену' : 'Найти смену'}</button>}
    </Empty>}
  </>;
}
