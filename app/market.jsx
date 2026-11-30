'use client';

import Script from 'next/script';
import { useCallback, useEffect, useState } from 'react';
import { Brand, ErrorNotice, LinkButton, Loading } from './beauty-ui.jsx';
import { Discover, Login, ProfileForm, PublicProfile, Publish, ShiftDetail, Welcome, Work } from './beauty-views.jsx';
import { Icon } from './icons.jsx';
import { useApiResource } from './use-api-resource.js';

const emptyFilters = { line: '', station: '', day: '' };
const navItems = [
  { name: 'discover', label: 'Смены', icon: 'search' },
  { name: 'publish', label: 'Разместить', icon: 'plus', salon: true },
  { name: 'work', label: 'Мои смены', icon: 'calendar' },
  { name: 'account', label: 'Профиль', icon: 'user' }
];

function ScreenResult({ result, children, retry }) {
  if (result.loading) return <Loading />;
  if (result.error) return <><ErrorNotice message={result.error} /><LinkButton onClick={retry}>Повторить</LinkButton></>;
  return result.data ? children(result.data) : null;
}

export default function Market({ botName }) {
  const [init, setInit] = useState('');
  const [telegramReady, setTelegramReady] = useState(false);
  const [splash, setSplash] = useState(false);
  const [session, setSession] = useState(null);
  const [stack, setStack] = useState([]);
  const [filters, setFilters] = useState(emptyFilters);
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState('');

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

  useEffect(() => {
    if (!init || window.matchMedia('(prefers-reduced-motion: reduce)').matches || sessionStorage.getItem('alaulu-welcomed')) return;
    sessionStorage.setItem('alaulu-welcomed', '1');
    setSplash(true);
    const timeout = setTimeout(() => setSplash(false), 3000);
    return () => clearTimeout(timeout);
  }, [init]);

  const api = useCallback(async (endpoint, body, signal) => {
    const headers = init ? { 'X-Telegram-Init-Data': init } : {};
    const photo = body instanceof Blob;
    if (body !== undefined) headers['Content-Type'] = photo ? body.type : 'application/json';
    const response = await fetch(`/api/${endpoint}`, {
      method: body === undefined ? 'GET' : 'POST', headers, cache: 'no-store', signal,
      body: body === undefined ? undefined : photo ? body : JSON.stringify(body)
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || data == null) throw new Error(data?.error || 'Не удалось загрузить данные. Попробуйте ещё раз.');
    return data;
  }, [init]);

  const auth = useApiResource(api, init ? 'me' : null, 0);
  const account = session?.init === init ? session.account : auth.data;
  const profile = account?.profile;
  const current = stack.at(-1) || { name: profile ? 'discover' : 'welcome' };
  const tab = stack[0]?.name || current.name;
  const child = stack.length > 1 || ['register', 'edit', 'shift', 'public'].includes(current.name);
  const refresh = () => setRevision(value => value + 1);
  const view = useApiResource(api, current.name === 'shift' ? `shifts/${current.id}` :
    current.name === 'public' || (current.name === 'account' && profile) ? `profiles/${current.id || profile.id}` :
      current.name === 'work' && profile ? 'work' : null, revision);

  const back = useCallback(() => { setNotice(''); setStack(items => items.slice(0, -1)); }, []);
  const go = name => { setNotice(''); setStack([{ name }]); };
  const push = screen => {
    setNotice('');
    setStack(items => [...(items.length ? items : [{ name: profile ? 'discover' : 'welcome' }]), screen]);
  };

  useEffect(() => { window.scrollTo({ top: 0 }); }, [current.name, current.id]);
  useEffect(() => {
    const sdk = window.Telegram?.WebApp;
    if (!init || !sdk?.isVersionAtLeast('6.1')) return;
    if (child) { sdk.BackButton.onClick(back); sdk.BackButton.show(); }
    return () => { sdk.BackButton.offClick(back); sdk.BackButton.hide(); };
  }, [init, child, back]);

  async function answer(id, action, data = {}) {
    await api(`applications/${id}/${action}`, data);
    refresh();
    setNotice({ accept: 'Выход мастера подтверждён.', decline: 'Отклик отклонён.', cancel: 'Отклик отменён.', review: 'Отзыв опубликован.' }[action]);
  }

  const openShift = id => push({ name: 'shift', id });
  const openProfile = id => push({ name: 'public', id });
  const choose = role => push({ name: 'register', role });
  const browse = () => go('discover');
  const publish = () => go('publish');
  const login = <Login botName={botName} launchError={auth.error} ready={telegramReady} />;

  function saved(updated) {
    setSession({ init, account: { ...account, profile: updated } });
    go(profile ? 'account' : updated.role === 'salon' ? 'work' : 'discover');
    if (profile) setNotice('Профиль обновлён.');
    refresh();
  }

  function render() {
    switch (current.name) {
      case 'welcome':
        return <Welcome choose={choose} browse={browse} />;
      case 'discover':
        return <Discover filters={filters} setFilters={setFilters} openShift={openShift} publish={profile?.role === 'salon' ? publish : undefined} api={api} revision={revision} />;
      case 'register':
        return auth.loading ? <Loading /> : !account?.user ? login : profile ? <PublicProfile data={profile} edit={() => go('account')} /> :
          <ProfileForm key={current.role} role={current.role} api={api} user={account.user} onDone={saved} />;
      case 'edit':
        return profile ? <ProfileForm api={api} user={account.user} profile={profile} role={profile.role} onDone={saved} /> : login;
      case 'account':
        return auth.loading ? <Loading /> : !profile ? account?.user ?
          <Welcome choose={choose} browse={browse} /> : login :
          <ScreenResult result={view} retry={refresh}>{data => <PublicProfile data={data} edit={() => push({ name: 'edit' })} />}</ScreenResult>;
      case 'public':
        return <ScreenResult result={view} retry={refresh}>{data => <PublicProfile data={data} />}</ScreenResult>;
      case 'publish':
        return profile?.role === 'salon' ? <Publish api={api} profile={profile} onDone={shift => {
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
        return <ScreenResult result={view} retry={refresh}>{data => <ShiftDetail shift={data} profile={profile} openProfile={openProfile} register={() => choose('master')} work={() => go('work')} apply={async () => {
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
    {splash && <div className="splash" aria-hidden="true" onClick={() => setSplash(false)}><Brand /></div>}
    <main className={`shell screen-${current.name}`} inert={splash || undefined}>
      {child && <div className="back-row"><LinkButton icon="back" onClick={back}>Назад</LinkButton></div>}
      {notice && <p role="status" className="notice success">{notice}</p>}
      {render()}
    </main>
    {current.name !== 'welcome' && <nav className="bottom-nav" aria-label="Основная навигация" inert={splash || undefined}>
      <div>{navItems.filter(item => !item.salon || profile?.role === 'salon').map(item => (
        <button type="button" aria-current={tab === item.name ? 'page' : undefined} key={item.name} onClick={() => go(item.name)}><Icon name={item.icon} size={26} /><span>{item.label}</span></button>
      ))}</div>
    </nav>}
  </>;
}
