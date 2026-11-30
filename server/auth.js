import { createHmac, timingSafeEqual } from 'node:crypto';

const hmac = (key, data) => createHmac('sha256', key).update(data).digest();

export function httpOrigin(value) {
  const url = URL.parse(value);
  return url && ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.origin : null;
}

function matches(expected, hash) {
  return typeof hash === 'string' && /^[a-f\d]{64}$/i.test(hash) && timingSafeEqual(expected, Buffer.from(hash, 'hex'));
}

export function telegramUser(raw, token, now = Date.now()) {
  if (!token || typeof raw !== 'string' || !raw || raw.length > 12_000) return null;
  const params = new URLSearchParams(raw);
  if (new Set(params.keys()).size !== params.size) return null;
  const hash = params.get('hash');
  params.delete('hash');
  params.sort();
  const checkString = [...params].map(([key, value]) => `${key}=${value}`).join('\n');
  if (!matches(hmac(hmac('WebAppData', token), checkString), hash)) return null;
  const age = Math.floor(now / 1000) - Number(params.get('auth_date'));
  if (!Number.isFinite(age) || age < -60 || age > 86_400) return null;
  try {
    const user = JSON.parse(params.get('user'));
    if (!Number.isSafeInteger(user?.id) || user.id <= 0) return null;
    const name = [user.first_name, user.last_name].filter(value => typeof value === 'string').join(' ').trim().slice(0, 100);
    let photo = '';
    if (typeof user.photo_url === 'string' && user.photo_url.length <= 1500) {
      const url = URL.parse(user.photo_url);
      if (url?.protocol === 'https:' && /(^|\.)telegram\.org$|(^|\.)t\.me$/i.test(url.hostname)) photo = url.href;
    }
    return { id: String(user.id), name: name || 'Пользователь Telegram', photo };
  } catch {
    return null;
  }
}
