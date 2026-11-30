'use client';

import Script from 'next/script';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Brand, ErrorNotice, LinkButton, Loading } from './beauty-ui.jsx';
import { Discover, Login, Publish, ShiftDetail, Welcome, Work } from './beauty-views.jsx';
import { Icon } from './icons.jsx';
import { FilterScreen } from './pickers.jsx';
import { ProfileForm, PublicProfile } from './profile.jsx';
import { useApiResource } from './use-api-resource.js';

const emptyFilters = { line: '', station: '', day: '' };
const tagline = 'beauty подработка';
const navItems = [
  { name: 'discover', label: 'Смены', icon: 'search' },
  { name: 'publish', label: 'Разместить', icon: 'plus', salon: true },
  { name: 'work', label: 'Мои смены', icon: 'calendar' },
  { name: 'account', label: 'Профиль', icon: 'user' }
];

function Splash({ onFinish }) {
  const [typed, setTyped] = useState(0);
  useEffect(() => {
    let show = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (show) {
      try {
        if (sessionStorage.getItem('alaulu-intro-v2')) show = false;
      } catch { /* Some Telegram WebViews restrict session storage. */ }
    }
    if (!show) { onFinish(); return; }
    let interval;
    const start = window.setTimeout(() => {
      interval = window.setInterval(() => setTyped(length => Math.min(length + 1, tagline.length)), 83);
    }, 420);
    const end = window.setTimeout(() => {
      try { sessionStorage.setItem('alaulu-intro-v2', '1'); } catch { /* Optional session marker. */ }
      onFinish();
    }, 2750);
    return () => {
      window.clearTimeout(start);
      window.clearInterval(interval);
      window.clearTimeout(end);
    };
  }, [onFinish]);
  return <div className="splash" aria-label={`AlaUlu. ${tagline}`} role="status">
    <span aria-hidden="true"><Brand /></span>
    <span className="splash-tagline" aria-hidden="true">{tagline.slice(0, typed)}<span className="type-cursor" /></span>
  </div>;
}

function ScreenResult({ result, children, retry }) {
  if (result.loading) return <Loading />;
  if (result.error) return <><ErrorNotice message={result.error} /><LinkButton onClick={retry}>Повторить</LinkButton></>;
  return result.data ? children(result.data) : null;
}

export default function Market({ botName }) {
  const [init, setInit] = useState('');
  const [telegramReady, setTelegramReady] = useState(false);
  const [splash, setSplash] = useState(true);
  const [session, setSession] = useState(null);
  const [stack, setStack] = useState([]);
  const [filters, setFilters] = useState(emptyFilters);
  const [picker, setPicker] = useState(null);
  const [profileStep, setProfileStep] = useState(0);
  const [profileSaving, setProfileSaving] = useState(false);
  const [revision, setRevision] = useState(0);
  const [authRevision, setAuthRevision] = useState(0);
  const [notice, setNotice] = useState('');
  const opener = useRef(null);
  const finishSplash = useCallback(() => setSplash(false), []);

  const connectTelegram = useCallback(() => {
    const sdk = window.Telegram?.WebApp;
    if (sdk) {
      setInit(sdk.initData || '');
      if (sdk.initData) {
        sdk.ready();
        sdk.expand();
        if (sdk.isVersionAtLeast('6.1')) {
          sdk.setHeaderColor('#fbf7f4');
          sdk.setBackgroundColor('#fbf7f4');
        }
        if (sdk.isVersionAtLeast('7.10')) sdk.setBottomBarColor('#fffaf8');
      }
    }
    setTelegramReady(true);
  }, []);

  useEffect(() => {
    if (window.Telegram?.WebApp) connectTelegram();
    const timeout = setTimeout(() => setTelegramReady(true), 3000);
    return () => clearTimeout(timeout);
  }, [connectTelegram]);

  const api = useCallback(async (endpoint, body, signal) => {
    const headers = init ? { 'X-Telegram-Init-Data': init } : {};
    const photo = body instanceof Blob;
    if (body !== undefined) headers['Content-Type'] = photo ? body.type : 'application/json';
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort, { once: true });
    let expired = false;
    const timeout = setTimeout(() => { expired = true; abort(); }, 15_000);
    try {
      const response = await fetch(`/api/${endpoint}`, {
        method: body === undefined ? 'GET' : 'POST', headers, cache: 'no-store', signal: controller.signal,
        body: body === undefined ? undefined : photo ? body : JSON.stringify(body)
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || data == null) throw new Error(data?.error || 'Не удалось загрузить данные. Попробуйте ещё раз.');
      return data;
    } catch (error) {
      if (expired) throw new Error('Сервер долго не отвечает. Попробуйте ещё раз.');
      if (error instanceof TypeError) throw new Error('Не удалось связаться с сервером. Проверьте подключение и повторите.');
      throw error;
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abort);
    }
  }, [init]);

  const auth = useApiResource(api, init ? 'me' : null, authRevision);
  const account = session?.init === init ? session.account : auth.data;
  const profile = account?.profile;
  const current = stack.at(-1) || { name: profile ? 'discover' : 'welcome' };
  const tab = stack[0]?.name || current.name;
  const child = stack.length > 1 || ['register', 'edit', 'shift', 'public'].includes(current.name);
  const wizard = ['register', 'edit'].includes(current.name);
  const refresh = () => setRevision(value => value + 1);
  const view = useApiResource(api, current.name === 'shift' ? `shifts/${current.id}` :
    current.name === 'public' ? `profiles/${current.id}` :
      current.name === 'account' && profile ? 'account' : current.name === 'work' && profile ? 'work' : null, revision);

  const closePicker = useCallback(() => {
    const previous = opener.current;
    opener.current = null;
    setPicker(null);
    if (previous) window.requestAnimationFrame(() => {
      window.scrollTo({ top: previous.scroll });
      previous.field?.focus({ preventScroll: true });
    });
  }, []);

  function openPicker(screen) {
    opener.current = { field: document.activeElement, scroll: window.scrollY };
    setPicker(screen);
  }

  const back = useCallback(() => {
    if (profileSaving) return;
    if (picker?.enteredFromLines) { setPicker(current => ({ ...current, active: '', enteredFromLines: false })); return; }
    if (picker) { closePicker(); return; }
    if (wizard && profileStep > 0) { setProfileStep(step => step - 1); return; }
    setNotice('');
    setStack(items => items.slice(0, -1));
  }, [picker, closePicker, wizard, profileStep, profileSaving]);

  const go = name => { setNotice(''); setProfileStep(0); setStack([{ name }]); };
  const push = screen => {
    setNotice('');
    setProfileStep(0);
    setStack(items => [...(items.length ? items : [{ name: profile ? 'discover' : 'welcome' }]), screen]);
  };

  useEffect(() => { window.scrollTo({ top: 0 }); }, [current.name, current.id]);
  useEffect(() => {
    const sdk = window.Telegram?.WebApp;
    if (!init || !sdk?.isVersionAtLeast('6.1')) return;
    if (!splash && !profileSaving && (child || picker)) { sdk.BackButton.onClick(back); sdk.BackButton.show(); }
    return () => { sdk.BackButton.offClick(back); sdk.BackButton.hide(); };
  }, [init, child, picker, back, profileSaving, splash]);

  async function answer(id, action, data = {}) {
    await api(`applications/${id}/${action}`, data);
    refresh();
    setNotice({ accept: 'Выход мастера подтверждён.', decline: 'Отклик отклонён.', cancel: 'Отклик отменён.', review: 'Отзыв опубликован.' }[action]);
  }

  const openShift = id => push({ name: 'shift', id });
  const openProfile = id => push({ name: 'public', id });
  const choose = role => profile ? go('account') : push({ name: 'register', role });
  const browse = () => go('discover');
  const publish = () => go('publish');
  const work = () => go('work');
  const login = auth.loading ? <Loading /> : <Login botName={botName} launchError={auth.error} ready={telegramReady}
    retry={init && auth.error ? () => setAuthRevision(value => value + 1) : undefined} />;

  function saved(updated, message) {
    setSession({ init, account: { ...account, profile: updated } });
    go('account');
    setNotice(message || (profile ? 'Профиль обновлён.' : 'Профиль создан.'));
    refresh();
  }

  const wizardProps = { api, user: account?.user, step: profileStep, onStep: setProfileStep, onDone: saved, onSaving: setProfileSaving };
  function render() {
    switch (current.name) {
      case 'welcome':
        return <Welcome choose={choose} browse={browse} />;
      case 'discover':
        return <Discover filters={filters} setFilters={setFilters} openShift={openShift} publish={profile?.role === 'salon' ? publish : undefined} api={api} revision={revision} onPick={openPicker} />;
      case 'register':
        return auth.loading || !account?.user ? login : profile ? <PublicProfile data={profile} /> :
          <ProfileForm key={current.role} role={current.role} {...wizardProps} />;
      case 'edit':
        return profile ? <ProfileForm profile={profile} role={profile.role} {...wizardProps} /> : login;
      case 'account':
        return auth.loading ? <Loading /> : !profile ? account?.user ? <Welcome choose={choose} browse={browse} /> : login :
          <ScreenResult result={view} retry={refresh}>{data => <PublicProfile data={data} edit={() => push({ name: 'edit' })} work={work} preview={() => openProfile(profile.id)} />}</ScreenResult>;
      case 'public':
        return <ScreenResult result={view} retry={refresh}>{data => <PublicProfile data={data} />}</ScreenResult>;
      case 'publish':
        return profile?.role === 'salon' ? <Publish api={api} profile={profile} onPick={openPicker} onDone={shift => {
          setStack([{ name: 'work' }, { name: 'shift', id: shift.id }]);
          setNotice('Смена опубликована.');
          refresh();
        }} /> : login;
      case 'work':
        return profile ? <Work result={view} profile={profile} publish={publish} browse={browse} openShift={openShift} openProfile={openProfile} answer={answer} cancelShift={async id => {
          await api(`shifts/${id}/cancel`, {});
          refresh();
          setNotice('Смена отменена.');
        }} /> : account?.user ? <Welcome choose={choose} browse={browse} /> : login;
      case 'shift':
        return <ScreenResult result={view} retry={refresh}>{data => <ShiftDetail shift={data} profile={profile} openProfile={openProfile} register={() => choose('master')} work={work} apply={async () => {
          await api(`shifts/${data.id}/apply`, {});
          refresh();
          setNotice('Отклик отправлен. Его увидит салон.');
        }} />}</ScreenResult>;
      default:
        return null;
    }
  }

  return <>
    <Script src="https://telegram.org/js/telegram-web-app.js" strategy="afterInteractive" onReady={connectTelegram} onError={() => setTelegramReady(true)} />
    {splash && <Splash onFinish={finishSplash} />}
    <main className={`shell screen-${current.name}`} hidden={Boolean(picker)} inert={splash || undefined}>
      {child && <div className="back-row"><LinkButton icon="back" onClick={back} disabled={profileSaving}>Назад</LinkButton></div>}
      {notice && <p role="status" className="notice success">{notice}</p>}
      {render()}
    </main>
    {picker && <main className="shell picker-shell"><FilterScreen picker={picker} back={back}
      onLine={active => setPicker(current => ({ ...current, active, enteredFromLines: true }))}
      onSelect={value => { picker.onSelect(value); closePicker(); }} /></main>}
    {!picker && current.name !== 'welcome' && <nav className="bottom-nav" aria-label="Основная навигация" inert={splash || profileSaving || undefined}>
      <div>{navItems.filter(item => !item.salon || profile?.role === 'salon').map(item => (
        <button type="button" aria-current={tab === item.name ? 'page' : undefined} key={item.name} onClick={() => go(item.name)}><Icon name={item.icon} size={26} /><span>{item.label}</span></button>
      ))}</div>
    </nav>}
  </>;
}
