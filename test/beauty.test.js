import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import pg from 'pg';
import { migrate } from '../db/migrate.js';
import { findStation, isDate, metroLines } from '../lib/metro.js';
import { telegramUser } from '../server/auth.js';
import { beauty, readPhoto, savePhoto } from '../server/beauty.js';

const salon = { id: '350001', name: 'Анна', photo: '' };
const master = { id: '350002', name: 'Вера', photo: '' };
const other = { id: '350003', name: 'Ирина', photo: '' };
const station = '1:чистые пруды';
const date = (offset = 2) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const draft = (fields = {}) => ({
  key: randomUUID(), station, day: date(), start: '10:00', end: '18:00', title: 'Мастер по укладке',
  description: 'Дневная смена в салоне', requirements: 'От двух лет опыта', address: 'Мясницкая, 24', pay: 5000, capacity: 1,
  ...fields
});

test('Telegram HMAC accepts authentic data and rejects changes, duplicates and stale timestamps', () => {
  const token = '123456:test-token';
  const now = Date.now();
  const fields = new URLSearchParams({ query_id: 'q1', auth_date: String(Math.floor(now / 1000)), user: JSON.stringify({ id: 350001, first_name: 'Анна', photo_url: 'invalid' }) });
  fields.sort();
  const check = [...fields].map(([key, value]) => `${key}=${value}`).join('\n');
  const key = createHmac('sha256', 'WebAppData').update(token).digest();
  fields.set('hash', createHmac('sha256', key).update(check).digest('hex'));
  assert.deepEqual(telegramUser(fields.toString(), token, now), salon);
  assert.equal(telegramUser(fields.toString(), token, now + 86_401_000), null);
  assert.equal(telegramUser(`${fields}&hash=${fields.get('hash')}`, token, now), null);
  fields.set('user', JSON.stringify({ id: 350002, first_name: 'Вера' }));
  assert.equal(telegramUser(fields.toString(), token, now), null);
});

test('metro keys are unambiguous and calendar rejects impossible dates', () => {
  const keys = metroLines.flatMap(line => line.stations.map(item => item.id));
  assert.equal(keys.length, new Set(keys).size);
  assert.equal(findStation(station).name, 'Чистые пруды');
  assert.equal(findStation(station).line.id, '1');
  assert.equal(findStation('14:москва-сити').line.stations.length, 31);
  assert.equal(findStation('17:бульвар генерала карбышева').line.stations.length, 5);
  assert.equal(isDate('2028-02-29'), true);
  assert.equal(isDate('2026-02-29'), false);
});

test('PostgreSQL: migrate, publish, filter, confirm, review and cancel', { skip: !process.env.TEST_DATABASE_URL && 'TEST_DATABASE_URL is not configured' }, async t => {
  const connectionString = process.env.TEST_DATABASE_URL;
  const bootstrap = new pg.Pool({ connectionString });
  const schema = `test_${randomUUID().replaceAll('-', '')}`;
  const db = new pg.Pool({ connectionString, options: `-c search_path=${schema}`, max: 10 });
  t.after(async () => {
    await db.end();
    try { await bootstrap.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); }
    finally { await bootstrap.end(); }
  });
  await bootstrap.query(`CREATE SCHEMA ${schema}`);
  await Promise.all([migrate(db), migrate(db)]);
  assert.equal((await db.query('SELECT count(*)::int AS count FROM schema_migrations')).rows[0].count, 4);

  const call = (endpoint, user = null, data) => {
    const url = new URL(endpoint, 'http://localhost/');
    return beauty(db, { method: data === undefined ? 'GET' : 'POST', path: url.pathname.slice(1).split('/'), query: url.searchParams, user, body: async () => data });
  };
  const create = (user, input) => call('me', user, { name: user.name, ...input });
  const apply = (shift, user) => call(`shifts/${shift.id}/apply`, user, {});
  const act = (application, action, user, data = {}) => call(`applications/${application.id}/${action}`, user, data);

  assert.deepEqual(await call('me'), { user: null, profile: null });
  assert.deepEqual(await call('shifts'), { shifts: [], nextOffset: null });
  await assert.rejects(call('shifts', null, draft()), { status: 401 });

  const salonProfile = await create(salon, { role: 'salon', name: 'Салон Сирень', address: 'Мясницкая, 24' });
  const profile = await create(master, { role: 'master', skills: 'Укладки', experience: '6' });
  assert.equal(profile.extra_skills, 'Укладки');
  await assert.rejects(create(other, { role: 'master', specialties: ['other'], experience: 7 }), { status: 400 });
  const otherProfile = await create(other, { role: 'master', specialties: ['haircut', 'color', 'haircut'], extraSkills: 'Сложные техники', experience: 7 });
  assert.deepEqual(otherProfile.specialties, ['haircut', 'color']);
  assert.equal(otherProfile.skills, 'Стрижки, Окрашивание волос, Сложные техники');
  await assert.rejects(call('account'), { status: 401 });
  await assert.rejects(create(master, { role: 'salon', address: 'Мясницкая, 24' }), { status: 409 });
  await assert.rejects(call('shifts', master, draft()), { status: 403 });
  await assert.rejects(call('shifts', salon, draft({ day: '2026-02-29' })), { status: 400 });
  const input = draft({ start: '00:10', end: '07:00' });
  const [shift, duplicate] = await Promise.all([call('shifts', salon, input), call('shifts', salon, input)]);
  assert.equal(shift.id, duplicate.id);
  const search = `shifts?${new URLSearchParams({ line: '1', station, day: input.day })}`;
  const matches = (await call(search)).shifts;
  assert.equal(matches.length, 1);
  assert.equal(matches[0].id, shift.id);
  assert.equal(matches[0].day, input.day);
  assert.equal(matches[0].start_time, '00:10');
  assert.equal((await call('shifts?line=2')).shifts.length, 0);
  await assert.rejects(call(`shifts?${new URLSearchParams({ line: '2', station })}`), { status: 400 });

  const [first, second] = await Promise.all([apply(shift, master), apply(shift, other)]);
  assert.equal((await apply(shift, master)).id, first.id);
  assert.equal((await call('work', salon))[0].applications.length, 2);
  await assert.rejects(act(first, 'accept', master), { status: 404 });
  const accepted = await Promise.allSettled([act(first, 'accept', salon), act(second, 'accept', salon)]);
  assert.equal(accepted.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(accepted.find(result => result.status === 'rejected').reason.status, 409);
  const [winner, confirmed, target, outsider] = accepted[0].status === 'fulfilled' ? [master, first, profile, other] : [other, second, otherProfile, master];
  assert.equal((await call('work', winner))[0].status, 'confirmed');
  assert.equal((await call(search)).shifts.length, 0);
  await assert.rejects(act(confirmed, 'review', winner, { stars: 5, comment: 'Хорошо' }), { status: 409 });

  const overlap = await call('shifts', salon, draft({ day: input.day, start: '01:00', end: '08:00' }));
  const overlapping = await apply(overlap, winner);
  await assert.rejects(act(overlapping, 'accept', salon), { status: 409 });
  await act(overlapping, 'cancel', winner);
  await call(`shifts/${overlap.id}/cancel`, salon, {});
  assert.equal((await call(`shifts/${overlap.id}`)).cancelled, true);

  await db.query("UPDATE beauty_shifts SET starts_at = now() - interval '10 hours', ends_at = now() - interval '2 hours' WHERE id=$1", [shift.id]);
  assert.equal((await call('work', winner)).find(item => item.id === shift.id).can_review, true);
  await assert.rejects(act(confirmed, 'review', outsider, { stars: 5, comment: 'Чужая смена' }), { status: 404 });
  await act(confirmed, 'review', winner, { stars: 5, comment: 'Отличный салон' });
  await act(confirmed, 'review', winner, { stars: 1, comment: 'Повторный отзыв' });
  await act(confirmed, 'review', salon, { stars: 4, comment: 'Хорошая работа' });
  const reviewedSalon = await call(`profiles/${salonProfile.id}`);
  const reviewedMaster = await call(`profiles/${target.id}`);
  assert.equal(reviewedSalon.rating, 5);
  assert.equal(reviewedSalon.review_count, 1);
  assert.equal(reviewedMaster.reviews[0].comment, 'Хорошая работа');
  assert.equal(reviewedMaster.written_reviews, undefined);
  const account = await call('account', winner);
  assert.equal(account.reviews[0].author_id, salonProfile.id);
  assert.equal(account.written_reviews[0].comment, 'Отличный салон');
  assert.equal(account.written_reviews[0].target_id, salonProfile.id);

  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l1EAAAAASUVORK5CYII=', 'base64');
  await assert.rejects(savePhoto(db, winner, 'image/svg+xml', png), { status: 400 });
  const photo = await savePhoto(db, winner, 'image/png', png);
  assert.match(photo.photo, new RegExp(`^/api/photos/${target.id}\\?v=`));
  assert.deepEqual((await readPhoto(db, target.id)).photo_data, png);
});
