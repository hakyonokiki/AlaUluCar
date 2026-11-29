import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import pg from 'pg';
import { migrate } from '../db/migrate.js';
import { telegramUser } from '../server/auth.js';
import { marketplace } from '../server/marketplace.js';

const driver = { id: '350001', name: 'Анна', photo: '' };
const passenger = { id: '350002', name: 'Иван', photo: '' };
const other = { id: '350003', name: 'Вера', photo: '' };
const date = (offset = 2) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const offer = (fields = {}) => ({ key: randomUUID(), origin: 'Москва', destination: 'Казань', pickup: 'Казанский вокзал', dropoff: 'Казань-1', day: date(), time: '10:00', duration: 480, seats: 2, price: 125000, vehicle: 'Лада Веста', mode: 'request', ...fields });

test('Telegram HMAC accepts authentic data and rejects changes, duplicates and stale timestamps', () => {
  const token = '123456:test-token';
  const now = Date.now();
  const fields = new URLSearchParams({ query_id: 'q1', auth_date: String(Math.floor(now / 1000)), user: JSON.stringify({ id: 350001, first_name: 'Анна', photo_url: 'invalid' }) });
  fields.sort();
  const check = [...fields].map(([key, value]) => `${key}=${value}`).join('\n');
  const key = createHmac('sha256', 'WebAppData').update(token).digest();
  fields.set('hash', createHmac('sha256', key).update(check).digest('hex'));
  assert.deepEqual(telegramUser(fields.toString(), token, now), driver);
  assert.equal(telegramUser(fields.toString(), token, now + 86_401_000), null);
  assert.equal(telegramUser(`${fields}&hash=${fields.get('hash')}`, token, now), null);
  fields.set('user', JSON.stringify({ id: 350002, first_name: 'Иван' }));
  assert.equal(telegramUser(fields.toString(), token, now), null);
});

test('PostgreSQL: migrations, Russian routes, bookings, permissions and reviews', { skip: !process.env.TEST_DATABASE_URL && 'TEST_DATABASE_URL is not configured' }, async t => {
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
  assert.equal((await db.query("SELECT count(*)::int AS count FROM schema_migrations WHERE name IN ('001_marketplace.sql', '002_ride_coordinates.sql')")).rows[0].count, 2);
  const call = (endpoint, user = null, data) => {
    const url = new URL(endpoint, 'http://localhost/');
    return marketplace(db, { method: data === undefined ? 'GET' : 'POST', path: url.pathname.slice(1).split('/'), query: url.searchParams, user, body: async () => data });
  };
  assert.deepEqual(await call('rides'), { rides: [], nextOffset: null });
  assert.deepEqual(await call('profile'), { user: null });
  await assert.rejects(call('rides', null, offer()), { status: 401 });

  const input = offer({ origin: ' екатеринбург ', destination: 'Москва', day: date(), time: '00:10', duration: 240, pickup: 'Железнодорожный вокзал', dropoff: 'Казанский вокзал', pickupPoint: { lat: 56.858, lon: 60.605 }, dropoffPoint: { lat: 55.773, lon: 37.655 } });
  await assert.rejects(call('rides', driver, { ...input, pickupPoint: { lat: 156, lon: 60 } }), { status: 400 });
  const [ride, duplicate] = await Promise.all([call('rides', driver, input), call('rides', driver, input)]);
  assert.equal(ride.id, duplicate.id);
  assert.equal(ride.origin, 'Екатеринбург');
  assert.equal(ride.day, input.day);
  assert.equal(ride.time, '00:10');
  assert.equal(ride.arrival_time, '02:10');
  assert.equal(ride.pickup_lat, input.pickupPoint.lat);
  assert.equal(ride.dropoff_lon, input.dropoffPoint.lon);
  const ridePath = `rides/${ride.id}`;
  const search = `rides?${new URLSearchParams({ from: 'ЕКАТЕРИНБУРГ', to: 'москва', day: input.day, seats: '2' })}`;
  assert.deepEqual((await call(search)).rides.map(row => row.id), [ride.id]);
  assert.deepEqual((await call(`rides?${new URLSearchParams({ from: 'вокзал', to: 'Казанский' })}`)).rides.map(row => row.id), [ride.id]);
  assert.equal((await call(search, driver)).rides.length, 0);
  await assert.rejects(call(`${ridePath}/book`, driver, { seats: 1 }), { status: 409 });

  const contention = await Promise.allSettled([call(`${ridePath}/book`, passenger, { seats: 2 }), call(`${ridePath}/book`, other, { seats: 2 })]);
  const winner = contention[0].status === 'fulfilled' ? passenger : other;
  const loser = winner === passenger ? other : passenger;
  const won = contention.find(result => result.status === 'fulfilled').value;
  assert.equal(contention.find(result => result.status === 'rejected').reason.status, 409);
  assert.equal(won.status, 'pending');
  assert.equal((await call(`${ridePath}/book`, winner, { seats: 2 })).id, won.id);
  assert.equal((await call(ridePath, winner)).booking.status, 'pending');
  assert.equal((await call(search)).rides.length, 0);
  await assert.rejects(call(`bookings/${won.id}/accept`, loser, {}), { status: 404 });
  await call(`bookings/${won.id}/accept`, driver, {});
  assert.equal((await call('trips', winner)).bookings[0].status, 'confirmed');
  assert.equal((await call('trips', driver)).offers[0].bookings.length, 1);

  const thread = await call('conversations', winner, { rideId: ride.id });
  const conversation = `conversations/${thread.id}`;
  await call(conversation, winner, { message: 'Где встречаемся?' });
  assert.equal((await call('conversations', driver))[0].id, thread.id);
  await call(conversation, driver, { message: 'У входа.' });
  assert.deepEqual((await call(conversation, winner)).messages.map(row => row.mine), [true, false]);
  await assert.rejects(call(conversation, loser), { status: 404 });

  await call(`bookings/${won.id}/cancel`, winner, {});
  assert.equal((await call(ridePath)).available, 2);
  const request = await call(`${ridePath}/book`, loser, { seats: 1 });
  await call(`bookings/${request.id}/decline`, driver, {});
  assert.equal((await call(ridePath)).available, 2);
  const second = await call(`${ridePath}/book`, loser, { seats: 1 });
  await call(`${ridePath}/cancel`, driver, {});
  assert.equal((await call('trips', loser)).bookings.find(row => row.id === second.id).status, 'cancelled');

  const instant = await call('rides', driver, offer({ mode: 'instant' }));
  const confirmed = await call(`rides/${instant.id}/book`, passenger, { seats: 1 });
  assert.equal(confirmed.status, 'confirmed');
  await assert.rejects(call(`bookings/${confirmed.id}/review`, passenger, { stars: 5 }), { status: 409 });
  await db.query("UPDATE rides SET departure_at = now() - interval '2 days' WHERE id = $1", [instant.id]);
  await call(`bookings/${confirmed.id}/review`, passenger, { stars: 5, comment: 'Удобная поездка' });
  await call(`bookings/${confirmed.id}/review`, passenger, { stars: 1 });
  const updated = await call(`rides/${instant.id}`);
  assert.equal(updated.rating, 5);
  assert.equal(updated.rating_count, 1);
  assert.equal(updated.reviews[0].comment, 'Удобная поездка');
});
