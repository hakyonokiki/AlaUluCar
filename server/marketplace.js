import { randomUUID } from 'node:crypto';
import { findCity } from '../lib/cities.js';
import { hasCoordinates } from '../lib/places.js';
import { transaction } from './postgres.js';

export function requireValue(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status, publicMessage: message });
}

const missing = (condition, message) => requireValue(condition, message, 404);
const conflict = (condition, message) => requireValue(condition, message, 409);
const validId = id => typeof id === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id);
const validDay = value => typeof value === 'string' && /^20\d\d-\d\d-\d\d$/.test(value) && Date.parse(value) && new Date(value).toISOString().slice(0, 10) === value;

function text(value, max, name, optional = false) {
  const cleaned = typeof value === 'string' ? value.trim() : '';
  requireValue((optional || cleaned.length > 0) && cleaned.length <= max && !cleaned.includes('\0'), `Проверьте поле «${name}» (до ${max} символов).`);
  return cleaned;
}

function whole(value, min, max, name) {
  const numeric = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
  requireValue(Number.isInteger(numeric) && numeric >= min && numeric <= max, `Поле «${name}» должно быть числом от ${min} до ${max}.`);
  return numeric;
}

const one = async (db, sql, params) => (await db.query(sql, params)).rows[0];
const all = async (db, sql, params) => (await db.query(sql, params)).rows;
const arrival = "r.departure_at + r.duration_minutes * interval '1 minute'";
const activeSeats = `SELECT COALESCE(sum(b.seats), 0)::int FROM bookings b WHERE b.ride_id = r.id AND b.status IN ('pending', 'confirmed')`;
const locations = `r.origin, r.destination, r.pickup, r.dropoff, r.pickup_lat, r.pickup_lon, r.dropoff_lat, r.dropoff_lon, r.origin_zone, r.destination_zone,
  to_char(r.departure_at AT TIME ZONE r.origin_zone, 'YYYY-MM-DD') AS day,
  to_char(r.departure_at AT TIME ZONE r.origin_zone, 'HH24:MI') AS time,
  to_char((${arrival}) AT TIME ZONE r.destination_zone, 'YYYY-MM-DD') AS arrival_day,
  to_char((${arrival}) AT TIME ZONE r.destination_zone, 'HH24:MI') AS arrival_time,
  r.duration_minutes AS duration, r.price_kopecks AS price`;
const rideSummary = `SELECT r.id, ${locations}, r.capacity, r.mode, r.vehicle, r.note, r.stops,
  r.cancelled_at IS NOT NULL AS cancelled, r.cancelled_at IS NULL AND r.departure_at > now() AS open,
  (${arrival}) <= now() AS finished,
  r.driver_id = $1::bigint AS mine, u.name AS driver, u.photo, (r.capacity - (${activeSeats})) AS available,
  COALESCE(rating.stars, 0) AS rating, rating.count AS rating_count
  FROM rides r JOIN users u ON u.id = r.driver_id
  LEFT JOIN LATERAL (SELECT avg(v.stars)::float AS stars, count(*)::int AS count
    FROM reviews v JOIN bookings b ON b.id = v.booking_id JOIN rides rr ON rr.id = b.ride_id
    WHERE rr.driver_id = r.driver_id) rating ON true`;

async function saveUser(db, user) {
  await db.query(`INSERT INTO users (id, name, photo) VALUES ($1, $2, $3)
    ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, photo = EXCLUDED.photo
    WHERE (users.name, users.photo) IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.photo)`, [user.id, user.name, user.photo]);
}

async function publicRide(db, id, viewer) {
  const ride = await one(db, `${rideSummary} WHERE r.id = $2`, [viewer, id]);
  missing(ride, 'Поездка не найдена.');
  return ride;
}

async function lockedRide(client, id) {
  const ride = await one(client, `SELECT id, driver_id, capacity, mode, cancelled_at, departure_at > now() AS future
    FROM rides WHERE id = $1 FOR UPDATE`, [id]);
  missing(ride, 'Поездка не найдена.');
  return ride;
}

function canChange(ride) {
  conflict(!ride.cancelled_at && ride.future, 'Эта поездка уже закрыта.');
}

async function search(db, params, viewer) {
  const from = text(params.get('from'), 100, 'Откуда', true);
  const to = text(params.get('to'), 100, 'Куда', true);
  const day = params.get('day') || '';
  const origin = from ? findCity(from) : null;
  const destination = to ? findCity(to) : null;
  requireValue(!origin || !destination || origin.name !== destination.name, 'Выберите разные города.');
  requireValue(!from || !to || from.toLocaleLowerCase('ru') !== to.toLocaleLowerCase('ru'), 'Укажите разные пункты маршрута.');
  requireValue(!day || validDay(day), 'Выберите корректную дату.');
  const seats = whole(params.get('seats') || 1, 1, 4, 'Пассажиры');
  const sort = params.get('sort') || 'time';
  const orders = {
    time: 'departure_at',
    price: 'price_kopecks, departure_at',
    duration: 'duration_minutes, departure_at'
  };
  requireValue(Object.hasOwn(orders, sort), 'Выберите способ сортировки.');
  const offset = whole(params.get('offset') || 0, 0, 20_000, 'Позиция');
  const rides = await all(db, `WITH matches AS (
    SELECT r.id, r.departure_at, r.price_kopecks, r.duration_minutes FROM rides r
    WHERE r.departure_at > now() AND r.cancelled_at IS NULL
      AND ($2::text IS NULL OR r.origin = $2) AND ($3::text IS NULL OR r.destination = $3)
      AND ($8::text IS NULL OR strpos(lower(r.pickup), lower($8)) > 0)
      AND ($9::text IS NULL OR strpos(lower(r.dropoff), lower($9)) > 0)
      AND ($4::date IS NULL OR (r.departure_at AT TIME ZONE r.origin_zone)::date = $4::date)
      AND (NOT $5::boolean OR r.mode = 'instant')
      AND ($1::bigint IS NULL OR r.driver_id <> $1)
      AND r.capacity - (${activeSeats}) >= $6
    ORDER BY ${orders[sort]}, id LIMIT 25 OFFSET $7
  ) ${rideSummary} JOIN matches ON matches.id = r.id ORDER BY ${orders[sort].split(', ').map(column => `r.${column}`).join(', ')}, r.id`, [viewer, origin?.name, destination?.name, day || null, params.get('instant') === '1', seats, offset, !origin && from || null, !destination && to || null]);
  return { rides: rides.slice(0, 24), nextOffset: rides.length > 24 && offset + 24 <= 20_000 ? offset + 24 : null };
}

async function publish(db, viewer, input) {
  const from = findCity(input.origin);
  const to = findCity(input.destination);
  requireValue(from && to && from.name !== to.name, 'Выберите разные города отправления и прибытия.');
  requireValue(validDay(input.day) && typeof input.time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(input.time), 'Укажите корректную дату и время отправления.');
  requireValue(['instant', 'request'].includes(input.mode), 'Выберите способ подтверждения брони.');
  requireValue(validId(input.key), 'Перезапустите публикацию поездки.');
  requireValue(input.pickupPoint == null || hasCoordinates(input.pickupPoint), 'Уточните точку посадки на карте.');
  requireValue(input.dropoffPoint == null || hasCoordinates(input.dropoffPoint), 'Уточните точку высадки на карте.');
  const id = randomUUID();
  const params = [id, viewer, from.name, to.name, from.zone, to.zone,
    text(input.pickup, 150, 'Место встречи'), text(input.dropoff, 150, 'Место высадки'), input.day, input.time,
    whole(input.duration, 5, 1440, 'Время в пути'), whole(input.price, 0, 5_000_000, 'Цена в копейках'),
    whole(input.seats, 1, 4, 'Свободные места'), input.mode, text(input.vehicle, 80, 'Автомобиль'),
    text(input.note, 600, 'Комментарий', true), text(input.stops, 200, 'Остановки', true), input.key,
    input.pickupPoint?.lat, input.pickupPoint?.lon, input.dropoffPoint?.lat, input.dropoffPoint?.lon];
  const created = await one(db, `WITH schedule AS (SELECT ($9::date + $10::time) AT TIME ZONE $5 AS departure)
    INSERT INTO rides (id, driver_id, origin, destination, origin_zone, destination_zone, pickup, dropoff,
      departure_at, duration_minutes, price_kopecks, capacity, mode, vehicle, note, stops, publish_key,
      pickup_lat, pickup_lon, dropoff_lat, dropoff_lon)
    SELECT $1, $2, $3, $4, $5, $6, $7, $8, departure, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22
    FROM schedule WHERE departure > now() AND departure <= now() + interval '1 year'
    ON CONFLICT (driver_id, publish_key) DO NOTHING RETURNING id`, params);
  const published = created || await one(db, 'SELECT id FROM rides WHERE driver_id = $1 AND publish_key = $2', [viewer, input.key]);
  requireValue(published, 'Выберите будущее время отправления в пределах года.');
  return publicRide(db, published.id, viewer);
}

async function reserve(db, id, viewer, input) {
  const seats = whole(input.seats, 1, 4, 'Количество мест');
  return transaction(db, async client => {
    const ride = await lockedRide(client, id);
    canChange(ride);
    conflict(ride.driver_id !== viewer, 'Вы водитель этой поездки.');
    const existing = await one(client, `SELECT id, seats, status FROM bookings WHERE ride_id = $1 AND passenger_id = $2
      AND status IN ('pending', 'confirmed')`, [id, viewer]);
    if (existing) {
      conflict(existing.seats === seats, 'У вас уже есть бронь. Её можно изменить через отмену в разделе «Мои поездки».');
      return existing;
    }
    const { reserved } = await one(client, `SELECT COALESCE(sum(seats), 0)::int AS reserved FROM bookings
      WHERE ride_id = $1 AND status IN ('pending', 'confirmed')`, [id]);
    conflict(ride.capacity - reserved >= seats, 'Столько мест уже нет. Уменьшите число мест или выберите другую поездку.');
    return one(client, `INSERT INTO bookings (id, ride_id, passenger_id, seats, status) VALUES ($1, $2, $3, $4, $5)
      RETURNING id, seats, status`, [randomUUID(), id, viewer, seats, ride.mode === 'instant' ? 'confirmed' : 'pending']);
  });
}

async function cancelRide(db, id, viewer) {
  return transaction(db, async client => {
    const ride = await lockedRide(client, id);
    missing(ride.driver_id === viewer, 'Поездка не найдена.');
    if (!ride.cancelled_at) {
      canChange(ride);
      await client.query('UPDATE rides SET cancelled_at = now() WHERE id = $1', [id]);
      await client.query("UPDATE bookings SET status = 'cancelled' WHERE ride_id = $1 AND status IN ('pending', 'confirmed')", [id]);
    }
    return { ok: true };
  });
}

async function myTrips(db, viewer) {
  const [bookings, offers] = await Promise.all([
    all(db, `SELECT b.id, b.ride_id, b.status, b.seats, ${locations}, u.name AS driver,
      r.cancelled_at IS NULL AND r.departure_at > now() AND b.status IN ('pending', 'confirmed') AS can_cancel,
      (${arrival}) <= now() AS finished,
      b.status = 'confirmed' AND (${arrival}) <= now() AND v.booking_id IS NULL AS can_review
      FROM bookings b JOIN rides r ON r.id = b.ride_id JOIN users u ON u.id = r.driver_id
      LEFT JOIN reviews v ON v.booking_id = b.id WHERE b.passenger_id = $1 ORDER BY r.departure_at DESC`, [viewer]),
    all(db, `${rideSummary} WHERE r.driver_id = $1 ORDER BY r.departure_at DESC`, [viewer])
  ]);
  const requests = offers.length ? await all(db, `SELECT b.id, b.ride_id, b.status, b.seats, u.name FROM bookings b
    JOIN users u ON u.id = b.passenger_id WHERE b.ride_id = ANY($1::uuid[]) ORDER BY b.created_at DESC`, [offers.map(offer => offer.id)]) : [];
  const grouped = Map.groupBy(requests, request => request.ride_id);
  return { bookings, offers: offers.map(offer => ({ ...offer, bookings: grouped.get(offer.id) || [] })) };
}

async function bookingAction(db, id, viewer, action, input) {
  return transaction(db, async client => {
    const link = await one(client, 'SELECT ride_id FROM bookings WHERE id = $1', [id]);
    missing(link, 'Бронь не найдена.');
    const ride = await lockedRide(client, link.ride_id);
    const booking = await one(client, `SELECT b.*, (${arrival}) <= now() AS ended
      FROM bookings b JOIN rides r ON r.id = b.ride_id WHERE b.id = $1`, [id]);
    const actor = ['accept', 'decline'].includes(action) ? ride.driver_id : booking.passenger_id;
    missing(actor === viewer, 'Бронь не найдена.');
    if (action === 'review') {
      conflict(booking.status === 'confirmed' && booking.ended, 'Отзыв можно оставить после подтверждённой поездки.');
      const stars = whole(input.stars, 1, 5, 'Оценка');
      const comment = text(input.comment, 500, 'Отзыв', true);
      await client.query('INSERT INTO reviews (booking_id, stars, comment) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [id, stars, comment]);
      return { ok: true };
    }
    const target = { cancel: 'cancelled', accept: 'confirmed', decline: 'declined' }[action];
    if (booking.status === target) return { ok: true };
    canChange(ride);
    conflict(booking.status === 'pending' || (action === 'cancel' && booking.status === 'confirmed'), 'Эта бронь уже обработана.');
    await client.query('UPDATE bookings SET status = $2 WHERE id = $1', [id, target]);
    return { ok: true };
  });
}

const threads = `SELECT c.id, r.origin, r.destination,
  CASE WHEN r.driver_id = $1 THEN p.name ELSE d.name END AS other,
  last.body AS latest, last.created_at AS latest_at
  FROM conversations c JOIN rides r ON r.id = c.ride_id JOIN users d ON d.id = r.driver_id
  JOIN users p ON p.id = c.passenger_id
  LEFT JOIN LATERAL (SELECT body, created_at FROM messages WHERE conversation_id = c.id ORDER BY id DESC LIMIT 1) last ON true`;

async function startConversation(db, viewer, { rideId }) {
  requireValue(validId(rideId), 'Поездка не найдена.', 404);
  return transaction(db, async client => {
    const ride = await lockedRide(client, rideId);
    conflict(ride.driver_id !== viewer && !ride.cancelled_at && ride.future, 'Для этой поездки нельзя открыть новый чат.');
    await client.query(`INSERT INTO conversations (id, ride_id, passenger_id) VALUES ($1, $2, $3)
      ON CONFLICT (ride_id, passenger_id) DO NOTHING`, [randomUUID(), rideId, viewer]);
    return one(client, 'SELECT id FROM conversations WHERE ride_id = $1 AND passenger_id = $2', [rideId, viewer]);
  });
}

export async function marketplace(db, { method, path, query, user, body }) {
  const [resource, id, action, extra] = path;
  const viewer = user?.id || null;
  const requireUser = () => requireValue(viewer, 'Откройте AlaUluCar в Telegram, чтобы продолжить.', 401);
  missing(!extra && (!id || validId(id)), 'Страница не найдена.');
  if (viewer && (method === 'POST' || resource === 'profile')) await saveUser(db, user);

  if (method === 'GET' && resource === 'profile' && !id) {
    if (!viewer) return { user: null };
    const stats = await one(db, `SELECT COALESCE(avg(v.stars)::float, 0) AS rating, count(*)::int AS rating_count
      FROM reviews v JOIN bookings b ON b.id = v.booking_id JOIN rides r ON r.id = b.ride_id WHERE r.driver_id = $1`, [viewer]);
    return { user: { name: user.name, photo: user.photo, ...stats } };
  }
  if (method === 'GET' && resource === 'rides' && !id) return search(db, query, viewer);
  if (method === 'GET' && resource === 'rides' && id && !action) {
    const ride = await publicRide(db, id, viewer);
    const [booking, reviews] = await Promise.all([
      viewer && one(db, `SELECT seats, status FROM bookings WHERE ride_id = $1 AND passenger_id = $2
        AND status IN ('pending', 'confirmed')`, [id, viewer]),
      all(db, `SELECT v.stars, v.comment, u.name FROM reviews v JOIN bookings b ON b.id = v.booking_id
        JOIN users u ON u.id = b.passenger_id JOIN rides previous ON previous.id = b.ride_id
        WHERE previous.driver_id = (SELECT driver_id FROM rides WHERE id = $1) ORDER BY v.created_at DESC LIMIT 10`, [id])
    ]);
    return { ...ride, booking: booking || null, reviews };
  }

  requireUser();
  if (method === 'POST' && resource === 'rides' && !id) return publish(db, viewer, await body());
  if (method === 'POST' && resource === 'rides' && action === 'book') return reserve(db, id, viewer, await body());
  if (method === 'POST' && resource === 'rides' && action === 'cancel') return cancelRide(db, id, viewer);
  if (method === 'GET' && resource === 'trips' && !id) return myTrips(db, viewer);
  if (method === 'POST' && resource === 'bookings' && ['cancel', 'accept', 'decline', 'review'].includes(action)) {
    return bookingAction(db, id, viewer, action, action === 'review' ? await body() : null);
  }
  if (resource === 'conversations' && !action) {
    if (!id && method === 'POST') return startConversation(db, viewer, await body());
    if (!id && method === 'GET') return all(db, `${threads} WHERE c.passenger_id = $1 OR (r.driver_id = $1 AND last.body IS NOT NULL)
      ORDER BY COALESCE(last.created_at, c.created_at) DESC`, [viewer]);
    if (id) {
      const thread = await one(db, `${threads} WHERE c.id = $2 AND (c.passenger_id = $1 OR r.driver_id = $1)`, [viewer, id]);
      missing(thread, 'Чат не найден.');
      if (method === 'GET') {
        const messages = await all(db, `SELECT id, body, created_at, sender_id = $1 AS mine FROM messages
          WHERE conversation_id = $2 ORDER BY id DESC LIMIT 100`, [viewer, id]);
        return { ...thread, messages: messages.reverse() };
      }
      if (method === 'POST') {
        const message = text((await body()).message, 1500, 'Сообщение');
        await db.query('INSERT INTO messages (conversation_id, sender_id, body) VALUES ($1, $2, $3)', [id, viewer, message]);
        return { ok: true };
      }
    }
  }
  missing(false, 'Действие не найдено.');
}
