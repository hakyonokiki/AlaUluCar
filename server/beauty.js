import { randomUUID } from 'node:crypto';
import { experienceOptions, maxExperienceMonths, maxExperienceYears, monthsInYear } from '../lib/experience.js';
import { findStation, metroLines, isDate } from '../lib/metro.js';
import { specialties, specialtyLabel } from '../lib/specialties.js';
import { transaction } from './postgres.js';

export function requireValue(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status, publicMessage: message });
}

const missing = (value, message) => requireValue(value, message, 404);
const conflict = (value, message) => requireValue(value, message, 409);
const idValid = value => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value || '');
const timeValid = value => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
const many = async (db, sql, values) => (await db.query(sql, values)).rows;
const one = async (db, sql, values) => (await many(db, sql, values))[0];

function text(value, { label, max, min = 0 }) {
  const clean = typeof value === 'string' ? value.trim() : '';
  requireValue(!clean.includes('\0') && clean.length >= min && clean.length <= max, `Проверьте поле «${label}» (${min || 'до'}${min ? '–' : ' '}${max} симв.).`);
  return clean;
}

function whole(value, min, max, label) {
  const number = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
  requireValue(Number.isInteger(number) && number >= min && number <= max, `Поле «${label}» должно быть числом от ${min} до ${max}.`);
  return number;
}

const image = `CASE WHEN p.photo_version IS NULL THEN p.photo_url ELSE '/api/photos/' || p.id::text || '?v=' || p.photo_version::text END`;
const profileSummary = `p.id, p.role, p.name, p.description, p.skills, p.specialties, p.extra_skills, p.experience, p.experience_months, p.address, ${image} AS photo`;
const withRating = `LEFT JOIN LATERAL (SELECT avg(stars)::float AS rating, count(*)::int AS review_count FROM beauty_reviews WHERE target_id = p.id) r ON true`;
const publicProfile = `SELECT ${profileSummary}, r.rating, r.review_count FROM beauty_profiles p ${withRating}`;
const timeFields = `s.starts_at, s.ends_at, s.station_id, s.line_id,
  to_char(s.starts_at AT TIME ZONE 'Europe/Moscow','YYYY-MM-DD') AS day,
  to_char(s.starts_at AT TIME ZONE 'Europe/Moscow','HH24:MI') AS start_time,
  to_char(s.ends_at AT TIME ZONE 'Europe/Moscow','HH24:MI') AS end_time,
  s.ends_at <= now() AS finished, s.starts_at > now() AND s.cancelled_at IS NULL AS open,
  s.cancelled_at IS NOT NULL AS cancelled`;
const confirmedCount = `SELECT count(*)::int FROM beauty_applications WHERE shift_id = s.id AND status = 'confirmed'`;
const shiftSummary = `SELECT s.id, s.title, s.description, s.requirements, s.address, s.pay, s.capacity,
  ${timeFields}, p.id AS salon_id, p.name AS salon, ${image} AS photo, r.rating, r.review_count,
  s.capacity - (${confirmedCount}) AS available FROM beauty_shifts s JOIN beauty_profiles p ON p.id = s.salon_id ${withRating}`;

async function ownProfile(db, user) {
  return user && one(db, `${publicProfile} WHERE p.user_id = $1`, [user.id]);
}

function skillFields(input, master) {
  if (!master) return { selected: [], extra: '', skills: '' };
  if (input.specialties === undefined) {
    const skills = text(input.skills, { label: 'Навыки', min: 2, max: 500 });
    return { selected: [], extra: skills, skills };
  }
  requireValue(Array.isArray(input.specialties) && input.specialties.length <= specialties.length &&
    input.specialties.every(specialtyLabel), 'Выберите специализации из списка.');
  const selected = [...new Set(input.specialties)];
  const extra = text(input.extraSkills, { label: 'Другие навыки', max: 500 });
  requireValue(selected.length || extra.length >= 2, 'Выберите специализацию или добавьте свои навыки.');
  return { selected, extra, skills: [...selected.map(specialtyLabel), extra].filter(Boolean).join(', ') };
}

async function saveProfile(db, user, input) {
  requireValue(['salon', 'master'].includes(input.role), 'Выберите роль.');
  const master = input.role === 'master';
  const { selected, extra, skills } = skillFields(input, master);
  let experienceMonths = null;
  if (master) {
    experienceMonths = input.experienceMonths === undefined
      ? whole(input.experience, 0, maxExperienceYears, 'Стаж') * monthsInYear
      : whole(input.experienceMonths, 0, maxExperienceMonths, 'Стаж в месяцах');
    requireValue(experienceOptions.includes(experienceMonths), 'Выберите стаж из значений на слайдере.');
  }
  const values = [randomUUID(), user.id, input.role,
    text(input.name, { label: 'Имя или название', min: 2, max: 100 }),
    text(input.description, { label: 'О себе', max: 1000 }),
    skills,
    master ? Math.floor(experienceMonths / monthsInYear) : null,
    master ? '' : text(input.address, { label: 'Адрес салона', min: 3, max: 200 }), user.photo || '', selected, extra, experienceMonths];
  return transaction(db, async client => {
    await client.query('INSERT INTO users (id, name, photo) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING', [user.id, user.name, user.photo || '']);
    const saved = await one(client, `INSERT INTO beauty_profiles (id, user_id, role, name, description, skills, experience, address, photo_url, specialties, extra_skills, experience_months)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (user_id) DO UPDATE SET name=EXCLUDED.name,
      description=EXCLUDED.description, skills=EXCLUDED.skills, experience=EXCLUDED.experience, address=EXCLUDED.address,
      specialties=EXCLUDED.specialties, extra_skills=EXCLUDED.extra_skills, experience_months=EXCLUDED.experience_months
      WHERE beauty_profiles.role = EXCLUDED.role RETURNING id`, values);
    conflict(saved, 'Роль закреплена за этим профилем.');
    return ownProfile(client, user);
  });
}

function receivedReviews(db, id) {
  return many(db, `SELECT v.application_id, v.stars, v.comment, v.created_at, p.id AS author_id, p.name AS author, ${image} AS photo
    FROM beauty_reviews v JOIN beauty_profiles p ON p.id=v.author_id WHERE v.target_id=$1 ORDER BY v.created_at DESC LIMIT 50`, [id]);
}

function writtenReviews(db, id) {
  return many(db, `SELECT v.application_id, v.stars, v.comment, v.created_at, p.id AS target_id, p.name AS target, ${image} AS photo
    FROM beauty_reviews v JOIN beauty_profiles p ON p.id=v.target_id WHERE v.author_id=$1 ORDER BY v.created_at DESC LIMIT 50`, [id]);
}

async function search(db, query) {
  const line = query.get('line') || null;
  const station = query.get('station') || null;
  const day = query.get('day') || null;
  requireValue(!line || metroLines.some(item => item.id === line), 'Выберите линию метро.');
  const location = station && findStation(station);
  requireValue(!station || (location && (!line || location.line.id === line)), 'Выберите станцию на указанной линии.');
  requireValue(!day || isDate(day), 'Выберите корректную дату.');
  const offset = whole(query.get('offset') || 0, 0, 10000, 'Страница');
  const shifts = await many(db, `WITH matches AS (SELECT s.id FROM beauty_shifts s
    WHERE s.starts_at > now() AND s.cancelled_at IS NULL AND ($1::text IS NULL OR s.line_id = $1)
      AND ($2::text IS NULL OR s.station_id = $2) AND ($3::date IS NULL OR
      (s.starts_at >= ($3::date::timestamp AT TIME ZONE 'Europe/Moscow') AND s.starts_at < (($3::date + 1)::timestamp AT TIME ZONE 'Europe/Moscow')))
      AND s.capacity > (${confirmedCount}) ORDER BY s.starts_at, s.id LIMIT 21 OFFSET $4)
    ${shiftSummary} JOIN matches m ON m.id = s.id ORDER BY s.starts_at, s.id`, [line, station, day, offset]);
  return { shifts: shifts.slice(0, 20), nextOffset: shifts.length > 20 && offset + 20 <= 10000 ? offset + 20 : null };
}

async function publish(db, salon, input) {
  const place = findStation(input.station);
  requireValue(place, 'Выберите станцию метро.');
  requireValue(isDate(input.day) && timeValid(input.start) && timeValid(input.end) && input.start !== input.end, 'Укажите дату и время начала и окончания смены.');
  requireValue(idValid(input.key), 'Начните публикацию заново.');
  const values = [randomUUID(), salon.id, input.key,
    text(input.title, { label: 'Название смены', min: 3, max: 110 }),
    text(input.description, { label: 'Описание', min: 3, max: 1500 }),
    text(input.requirements, { label: 'Требования', min: 2, max: 800 }),
    place.id, place.line.id, text(input.address, { label: 'Адрес', min: 3, max: 200 }),
    input.day, input.start, input.end, input.pay === '' || input.pay == null ? null : whole(input.pay, 0, 1000000, 'Оплата'),
    whole(input.capacity ?? 1, 1, 20, 'Места')];
  const created = await one(db, `WITH schedule AS (SELECT ($10::date + $11::time) AT TIME ZONE 'Europe/Moscow' AS begins,
      ($10::date + $12::time + CASE WHEN $12::time < $11::time THEN interval '1 day' ELSE interval '0 days' END)
        AT TIME ZONE 'Europe/Moscow' AS ends)
    INSERT INTO beauty_shifts (id,salon_id,publish_key,title,description,requirements,station_id,line_id,address,starts_at,ends_at,pay,capacity)
    SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,begins,ends,$13,$14 FROM schedule
    WHERE begins > now() AND begins < now() + interval '1 year' ON CONFLICT (salon_id,publish_key) DO NOTHING RETURNING id`, values);
  const published = created || await one(db, 'SELECT id FROM beauty_shifts WHERE salon_id = $1 AND publish_key = $2', [salon.id, input.key]);
  requireValue(published, 'Укажите будущую дату в пределах года.');
  return published;
}

async function lockShift(client, id) {
  const shift = await one(client, `SELECT id, salon_id, capacity, starts_at, ends_at, starts_at > now() AS future,
    ends_at <= now() AS finished, cancelled_at IS NOT NULL AS cancelled FROM beauty_shifts WHERE id=$1 FOR UPDATE`, [id]);
  missing(shift, 'Смена не найдена.');
  return shift;
}

function shiftOpen(shift) { conflict(!shift.cancelled && shift.future, 'Смена уже закрыта.'); }

async function available(client, shift) {
  const { count } = await one(client, "SELECT count(*)::int AS count FROM beauty_applications WHERE shift_id=$1 AND status='confirmed'", [shift.id]);
  return shift.capacity - count;
}

async function apply(db, id, master) {
  return transaction(db, async client => {
    const shift = await lockShift(client, id);
    shiftOpen(shift);
    const current = await one(client, 'SELECT id, status FROM beauty_applications WHERE shift_id=$1 AND master_id=$2', [id, master.id]);
    if (current && ['pending', 'confirmed'].includes(current.status)) return current;
    conflict(await available(client, shift) > 0, 'На смену уже набрали мастеров.');
    return one(client, `INSERT INTO beauty_applications (id,shift_id,master_id,status) VALUES ($1,$2,$3,'pending')
      ON CONFLICT (shift_id,master_id) DO UPDATE SET status='pending',created_at=now() RETURNING id,status`, [randomUUID(), id, master.id]);
  });
}

async function cancelShift(db, id, salon) {
  return transaction(db, async client => {
    const shift = await lockShift(client, id);
    missing(shift.salon_id === salon.id, 'Смена не найдена.');
    if (shift.cancelled) return { ok: true };
    shiftOpen(shift);
    await client.query('UPDATE beauty_shifts SET cancelled_at=now() WHERE id=$1', [id]);
    await client.query("UPDATE beauty_applications SET status='cancelled' WHERE shift_id=$1 AND status IN ('pending','confirmed')", [id]);
    return { ok: true };
  });
}

async function applicationAction(db, id, profile, action, input) {
  return transaction(db, async client => {
    const link = await one(client, 'SELECT shift_id FROM beauty_applications WHERE id=$1', [id]);
    missing(link, 'Заявка не найдена.');
    const shift = await lockShift(client, link.shift_id);
    const application = await one(client, 'SELECT id, master_id, status FROM beauty_applications WHERE id=$1', [id]);
    const salon = profile.id === shift.salon_id;
    const master = profile.id === application.master_id;
    if (action === 'review') {
      missing(salon || master, 'Заявка не найдена.');
      conflict(!shift.cancelled && shift.finished && application.status === 'confirmed', 'Отзыв доступен после подтверждённой смены.');
      const stars = whole(input.stars, 1, 5, 'Оценка');
      const comment = text(input.comment, { label: 'Отзыв', min: 1, max: 600 });
      await client.query(`INSERT INTO beauty_reviews (application_id,author_id,target_id,stars,comment)
        VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`, [id, profile.id, salon ? application.master_id : shift.salon_id, stars, comment]);
      return { ok: true };
    }

    missing(action === 'cancel' ? master : salon, 'Заявка не найдена.');
    const next = { accept: 'confirmed', decline: 'declined', cancel: 'cancelled' }[action];
    if (application.status === next) return { ok: true };
    shiftOpen(shift);
    conflict(application.status === 'pending' || (action === 'cancel' && application.status === 'confirmed'), 'Заявка уже обработана.');
    if (action === 'accept') {
      conflict(await available(client, shift) > 0, 'На смену уже набрали мастеров.');
      await client.query('SELECT id FROM beauty_profiles WHERE id=$1 FOR UPDATE', [application.master_id]);
      const overlapping = await one(client, `SELECT a.id FROM beauty_applications a JOIN beauty_shifts s ON s.id=a.shift_id
        WHERE a.master_id=$1 AND a.status='confirmed' AND s.cancelled_at IS NULL AND s.starts_at < $2 AND s.ends_at > $3 LIMIT 1`,
      [application.master_id, shift.ends_at, shift.starts_at]);
      conflict(!overlapping, 'У мастера уже есть подтверждённая смена в это время.');
    }
    await client.query('UPDATE beauty_applications SET status=$2 WHERE id=$1', [id, next]);
    return { ok: true };
  });
}

async function myShifts(db, profile) {
  if (profile.role === 'master') {
    return many(db, `SELECT a.id AS application_id, a.status, s.id, s.title, s.address, s.pay, p.name AS salon, ${image} AS photo,
      ${timeFields}, (a.status='confirmed' AND s.ends_at <= now() AND s.cancelled_at IS NULL AND v.application_id IS NULL) AS can_review
      FROM beauty_applications a JOIN beauty_shifts s ON s.id=a.shift_id JOIN beauty_profiles p ON p.id=s.salon_id
      LEFT JOIN beauty_reviews v ON v.application_id=a.id AND v.author_id=$1 WHERE a.master_id=$1 ORDER BY s.starts_at DESC`, [profile.id]);
  }
  const shifts = await many(db, `${shiftSummary} WHERE s.salon_id=$1 ORDER BY s.starts_at DESC`, [profile.id]);
  if (!shifts.length) return [];
  const candidates = await many(db, `SELECT a.id, a.shift_id, a.status, p.id AS master_id, p.name, p.skills, p.experience, p.experience_months, ${image} AS photo,
    r.rating, r.review_count, (a.status='confirmed' AND s.ends_at <= now() AND s.cancelled_at IS NULL AND v.application_id IS NULL) AS can_review
    FROM beauty_applications a JOIN beauty_shifts s ON s.id=a.shift_id JOIN beauty_profiles p ON p.id=a.master_id ${withRating}
    LEFT JOIN beauty_reviews v ON v.application_id=a.id AND v.author_id=$2 WHERE a.shift_id=ANY($1::uuid[])
    ORDER BY a.created_at`, [shifts.map(shift => shift.id), profile.id]);
  const groups = Map.groupBy(candidates, item => item.shift_id);
  return shifts.map(shift => ({ ...shift, applications: groups.get(shift.id) || [] }));
}

export async function savePhoto(db, user, media, bytes) {
  const type = {
    'image/jpeg': bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
    'image/png': bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    'image/webp': bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
  };
  requireValue(bytes.length > 20 && bytes.length <= 800000 && Object.hasOwn(type, media) && type[media], 'Загрузите фото в формате JPG, PNG или WebP размером до 800 КБ.');
  const saved = await one(db, `UPDATE beauty_profiles SET photo_type=$1,photo_data=$2,photo_version=$3 WHERE user_id=$4 RETURNING id`,
    [media, bytes, randomUUID(), user.id]);
  requireValue(saved, 'Сначала сохраните профиль.');
  return ownProfile(db, user);
}

export async function readPhoto(db, id) {
  missing(idValid(id), 'Фото не найдено.');
  const photo = await one(db, 'SELECT photo_type, photo_data FROM beauty_profiles WHERE id=$1 AND photo_data IS NOT NULL', [id]);
  missing(photo, 'Фото не найдено.');
  return photo;
}

export async function beauty(db, { method, path, query, user, body }) {
  const [resource, id, action, extra] = path;
  missing(!extra && (!id || idValid(id)), 'Страница не найдена.');
  if (method === 'GET' && resource === 'me' && !id) return { user: user ? { name: user.name, photo: user.photo } : null, profile: await ownProfile(db, user) || null };
  if (method === 'GET' && resource === 'shifts' && !id) return search(db, query);
  if (method === 'GET' && resource === 'profiles' && id && !action) {
    const profile = await one(db, `${publicProfile} WHERE p.id=$1`, [id]);
    missing(profile, 'Профиль не найден.');
    const reviews = await receivedReviews(db, id);
    return { ...profile, reviews };
  }
  if (method === 'GET' && resource === 'shifts' && id && !action) {
    const shift = await one(db, `${shiftSummary} WHERE s.id=$1`, [id]);
    missing(shift, 'Смена не найдена.');
    const profile = await ownProfile(db, user);
    const application = profile?.role === 'master' && await one(db, 'SELECT id,status FROM beauty_applications WHERE shift_id=$1 AND master_id=$2', [id, profile.id]);
    return { ...shift, application: application || null, mine: profile?.id === shift.salon_id };
  }

  requireValue(user, 'Откройте AlaUlu в Telegram, чтобы продолжить.', 401);
  if (method === 'POST' && resource === 'me' && !id) return saveProfile(db, user, await body());
  const profile = await ownProfile(db, user);
  requireValue(profile, 'Сначала заполните профиль.', 403);
  const role = expected => requireValue(profile.role === expected, 'Это действие недоступно для вашей роли.', 403);
  if (method === 'GET' && resource === 'account' && !id) {
    const [reviews, written_reviews] = await Promise.all([receivedReviews(db, profile.id), writtenReviews(db, profile.id)]);
    return { ...profile, reviews, written_reviews };
  }
  if (method === 'GET' && resource === 'work' && !id) return myShifts(db, profile);
  if (method === 'POST' && resource === 'shifts' && !id) { role('salon'); return publish(db, profile, await body()); }
  if (method === 'POST' && resource === 'shifts' && action === 'apply') { role('master'); return apply(db, id, profile); }
  if (method === 'POST' && resource === 'shifts' && action === 'cancel') { role('salon'); return cancelShift(db, id, profile); }
  if (method === 'POST' && resource === 'applications' && ['accept', 'decline', 'cancel', 'review'].includes(action))
    return applicationAction(db, id, profile, action, action === 'review' ? await body() : null);
  missing(false, 'Действие не найдено.');
}
