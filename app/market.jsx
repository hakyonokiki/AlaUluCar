'use client';

import Script from 'next/script';
import { useCallback, useEffect, useState } from 'react';
import { readStoredList, saveStoredList } from '../lib/places.js';
import { Icon } from './icons.jsx';
import { Avatar, Button, Empty, Navigation, Home, Login, Modal, PageTitle, RideCard, SearchForm, SectionTitle, api, blankSearch, dateTitle, money, seatsTitle } from './ui.jsx';
import { Conversation, Inbox, Publish, RideDetail, Route, Trips } from './workflows.jsx';

const names = { detail: 'Поездка', trips: 'Ваши поездки', inbox: 'Входящие', conversation: 'Чат', profile: 'Профиль', publish: 'Предложить поездку' };
const start = [{ page: 'home' }];
const historyKey = 'alaulucar.search-history.v1';

function useRemote(path, initData, revision = 0) {
  const key = path ? `${path}:${initData}:${revision}` : '';
  const [response, setResponse] = useState(null);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api(path, { initData, signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setResponse({ key, data });
    }).catch(error => {
      if (!controller.signal.aborted) setResponse({ key, error: error.message });
    });
    return () => controller.abort();
  }, [key, path, initData]);
  return response?.key === key ? response : {};
}

function RideResults({ criteria, initData, back, onSearch, onOpen }) {
  const [sort, setSort] = useState('time');
  const [instant, setInstant] = useState(false);
  const { from, to, day, returnDay, seats } = criteria;
  const params = { from, to, day, seats, sort, instant: instant ? 1 : 0 };
  const outbound = new URLSearchParams(params).toString();
  const inbound = returnDay && new URLSearchParams({ ...params, from: to, to: from, day: returnDay }).toString();
  return <>
    <PageTitle back={back} title={from ? <Route ride={{ origin: from, destination: to }} /> : 'Все поездки'} subtitle={`${dateTitle(day)} · ${seatsTitle(Number(seats))}`} />
    <SearchForm initial={criteria} onSearch={onSearch} />
    <div className="results-bar"><label className="check-label"><input type="checkbox" checked={instant} onChange={event => setInstant(event.target.checked)} /> Только мгновенная бронь</label>
      <label className="sort-label"><Icon name="sliders" size={19} /><span>Сортировка</span><select value={sort} onChange={event => setSort(event.target.value)}><option value="time">Ближайшие</option><option value="price">Дешевле</option><option value="duration">Быстрее</option></select></label>
    </div>
    <RideList key={`out-${outbound}`} search={outbound} title={inbound ? 'Туда' : ''} initData={initData} onOpen={onOpen} />
    {inbound && <div className="content-section"><RideList key={`return-${inbound}`} search={inbound} title="Обратно" initData={initData} onOpen={onOpen} /></div>}
  </>;
}

function RideList({ search, title, initData, onOpen }) {
  const [revision, setRevision] = useState(0);
  const first = useRemote(`rides?${search}`, initData, revision);
  const [pages, setPages] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const nextOffset = (pages.at(-1) || first.data)?.nextOffset;
  async function more() {
    setBusy(true);
    setError('');
    try { const result = await api(`rides?${search}&offset=${nextOffset}`, { initData }); setPages(current => [...current, result]); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  const rides = first.data ? [...new Map([first.data, ...pages].flatMap(page => page.rides).map(ride => [ride.id, ride])).values()] : [];
  return <section aria-label={title || 'Результаты поиска'}>
    {title && <SectionTitle title={title} />}
    {first.error ? <Empty icon="info" title="Поиск недоступен" note={first.error}><Button onClick={() => setRevision(current => current + 1)}>Повторить</Button></Empty>
      : !first.data ? <p className="loader" role="status">Ищем поездки…</p>
      : !rides.length ? <Empty icon="search" title="Поездки не найдены" note="Попробуйте другую дату или уменьшите число мест." />
      : <div className="ride-grid">{rides.map(ride => <RideCard key={ride.id} ride={ride} onOpen={onOpen} />)}</div>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {Number.isFinite(nextOffset) && <Button className="load-more" disabled={busy} onClick={more}>{busy ? 'Загружаем…' : 'Показать ещё'}</Button>}
  </section>;
}

export default function Market({ botName, geocoding }) {
  const [screens, setScreens] = useState(start);
  const [initData, setInitData] = useState('');
  const [criteria, setCriteria] = useState(blankSearch);
  const [history, setHistory] = useState([]);
  const [tripTab, setTripTab] = useState('upcoming');
  const [revision, setRevision] = useState(0);
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState(null);
  const [chatOverride, setChatOverride] = useState(null);
  const { page, id } = screens.at(-1);
  const profile = useRemote('profile', initData, revision);
  const user = profile.data?.user;
  const path = page === 'detail' ? `rides/${id}` : page === 'trips' ? 'trips' : page === 'inbox' ? 'conversations' : page === 'conversation' ? `conversations/${id}` : '';
  const remote = useRemote(page === 'detail' || user ? path : '', initData, revision);
  const refresh = () => setRevision(current => current + 1);
  useEffect(() => { setHistory(readStoredList(historyKey)); }, []);

  const boot = useCallback(() => {
    const tg = window.Telegram?.WebApp;
    if (!tg?.initData) return;
    setInitData(tg.initData);
    tg.ready();
    tg.expand();
    tg.setHeaderColor?.('#f5f7f4');
    tg.setBackgroundColor?.('#f5f7f4');
  }, []);

  const back = useCallback(() => {
    if (modal) { setModal(null); return; }
    setScreens(current => current.length > 1 ? current.slice(0, -1) : current);
    window.scrollTo(0, 0);
  }, [modal]);

  useEffect(() => {
    const button = window.Telegram?.WebApp?.BackButton;
    if (!initData || !button) return;
    if (screens.length > 1 || modal) button.show();
    else button.hide();
    button.onClick(back);
    return () => button.offClick(back);
  }, [back, initData, modal, screens.length]);

  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(null), 4200);
    return () => clearTimeout(timeout);
  }, [notice]);

  useEffect(() => {
    if (page !== 'conversation' || !user) return;
    const controller = new AbortController();
    const interval = setInterval(() => {
      if (document.hidden) return;
      api(`conversations/${id}`, { initData, signal: controller.signal }).then(data => {
        if (!controller.signal.aborted) setChatOverride(data);
      }).catch(() => {});
    }, 5000);
    return () => { controller.abort(); clearInterval(interval); };
  }, [page, id, initData, user]);

  function go(next, nextId, push = false) {
    setChatOverride(null);
    const screen = { page: next, id: nextId };
    setScreens(current => push ? [...current, screen] : [screen]);
    window.scrollTo(0, 0);
  }

  function search(options) {
    setCriteria(options);
    if (options.from && options.to) {
      const recent = history.filter(item => item.from !== options.from || item.to !== options.to);
      const next = [options, ...recent].slice(0, 6);
      setHistory(next);
      saveStoredList(historyKey, next);
    }
    if (page !== 'results') go('results', undefined, true);
  }

  function notify(text) { setNotice({ text }); }
  const apiCall = useCallback((endpoint, data, signal) => api(endpoint, { initData, data, signal }), [initData]);
  const openRide = rideId => go('detail', rideId, true);
  const openChat = chatId => go('conversation', chatId, true);
  const backLink = screens.length > 1 ? back : undefined;

  async function publish(payload) {
    await apiCall('rides', payload);
    setTripTab('upcoming');
    refresh();
    notify('Поездка опубликована.');
    go('trips');
  }

  function askBooking(ride, seats) {
    const request = ride.mode === 'request';
    setModal({ title: request ? 'Отправить заявку?' : 'Подтвердить бронь?', text: `${seatsTitle(seats)} · ${money(seats * ride.price)}`, submitText: request ? 'Отправить заявку' : 'Забронировать',
      submit: async () => {
        const booking = await apiCall(`rides/${ride.id}/book`, { seats });
        notify(booking.status === 'pending' ? 'Заявка отправлена водителю.' : 'Места забронированы.');
        setTripTab('upcoming');
        refresh();
        go('trips', undefined, true);
      } });
  }

  function tripAction(action, bookingId) {
    const actions = {
      accept: [`bookings/${bookingId}/accept`, 'Принять заявку?', 'Заявка принята.', 'Принять'],
      decline: [`bookings/${bookingId}/decline`, 'Отклонить заявку?', 'Заявка отклонена.', 'Отклонить', true],
      cancelBooking: [`bookings/${bookingId}/cancel`, 'Отменить бронь?', 'Бронь отменена.', 'Отменить бронь', true, 'Места вернутся в поиск.'],
      cancelRide: [`rides/${bookingId}/cancel`, 'Отменить поездку?', 'Поездка отменена.', 'Отменить поездку', true, 'Все заявки и брони по этой поездке будут отменены.'],
      review: [`bookings/${bookingId}/review`, 'Оцените водителя', 'Отзыв отправлен.', 'Оставить отзыв']
    };
    const [endpoint, title, success, submitText, danger, text] = actions[action];
    setModal({ title, text, submitText, danger, review: action === 'review', submit: async data => { await apiCall(endpoint, data); refresh(); notify(success); } });
  }

  async function messageDriver() {
    try { const thread = await apiCall('conversations', { rideId: id }); openChat(thread.id); }
    catch (error) { notify(error.message); }
  }

  let content;
  if (page === 'home') content = <Home criteria={criteria} onSearch={search} history={history} user={user} />;
  else if (page === 'results') content = <RideResults key={JSON.stringify(criteria)} criteria={criteria} initData={initData} back={backLink} onSearch={search} onOpen={openRide} />;
  else if (page !== 'detail' && !user && profile.error) content = <Empty icon="info" title="Не удалось войти" note={profile.error}><Button onClick={refresh}>Повторить</Button></Empty>;
  else if (page !== 'detail' && !profile.data) content = <p className="loader" role="status">Проверяем вход…</p>;
  else if (page !== 'detail' && !user) content = <><PageTitle title={names[page]} back={backLink} /><Login botName={botName} /></>;
  else if (page === 'publish') content = <Publish onPublish={publish} back={backLink} request={apiCall} geocoding={geocoding} />;
  else if (page === 'profile') content = <div className="narrow"><PageTitle title="Профиль" back={backLink} /><section className="surface detail-section"><div className="driver-detail"><Avatar name={user.name} photo={user.photo} large /><div><h2>{user.name}</h2><p>Аккаунт Telegram</p></div></div><p className="info-line"><Icon name="star" size={18} /> {user.rating_count ? `${user.rating.toFixed(1)} · оценок ${user.rating_count}` : 'Пока нет оценок водителя'}</p></section></div>;
  else if (remote.error) content = <><PageTitle title={names[page]} back={backLink} /><Empty icon="info" title="Не удалось загрузить страницу" note={remote.error}><Button onClick={refresh}>Повторить</Button></Empty></>;
  else if (!remote.data) content = <><PageTitle title={names[page]} back={backLink} /><p className="loader" role="status">Загружаем…</p></>;
  else if (page === 'detail') content = <RideDetail key={id} ride={remote.data} initialSeats={criteria.seats} user={user} back={backLink} onBook={seats => askBooking(remote.data, seats)} onMessage={messageDriver} onTrips={() => go('trips', undefined, true)} onLogin={() => go('profile', undefined, true)} />;
  else if (page === 'trips') content = <Trips data={remote.data} tab={tripTab} setTab={setTripTab} onOpen={openRide} onBrowse={() => go('home')} action={tripAction} back={backLink} />;
  else if (page === 'inbox') content = <Inbox chats={remote.data} onOpen={openChat} back={backLink} />;
  else if (page === 'conversation') {
    const chat = chatOverride?.id === id ? chatOverride : remote.data;
    const send = async message => {
      await apiCall(`conversations/${id}`, { message });
      const next = await apiCall(`conversations/${id}`).catch(() => null);
      if (next) setChatOverride(next);
    };
    content = <Conversation key={id} chat={chat} onSend={send} back={backLink} />;
  }

  return <>
    <Script src="https://telegram.org/js/telegram-web-app.js" strategy="afterInteractive" onReady={boot} />
    <main className="container" id="main">{content}</main>
    <Navigation page={page} go={next => go(next)} />
    {notice && <div className="toast" role="status" aria-live="polite">{notice.text}</div>}
    {modal && <Modal title={modal.title} onClose={() => setModal(null)} submitText={modal.submitText} onSubmit={modal.submit} danger={modal.danger}>
      {modal.text && <p>{modal.text}</p>}
      {modal.review && <><label className="form-field">Оценка<select name="stars" defaultValue="5">{[5, 4, 3, 2, 1].map(stars => <option key={stars} value={stars}>{stars} из 5</option>)}</select></label><label className="form-field">Впечатления о поездке<textarea name="comment" rows={3} maxLength={500} /></label></>}
    </Modal>}
  </>;
}
