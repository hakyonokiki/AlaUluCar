import { httpOrigin, telegramUser } from '../../../server/auth.js';
import { beauty, readPhoto, requireValue, savePhoto } from '../../../server/beauty.js';
import { pool } from '../../../server/postgres.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function readBytes(request, limit) {
  requireValue(request.body && Number(request.headers.get('content-length') || 0) <= limit, 'Запрос слишком большой.', 413);
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel().catch(() => {});
        requireValue(false, 'Запрос слишком большой.', 413);
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks, size);
  } finally {
    reader.releaseLock();
  }
}

async function readBody(request) {
  requireValue(/^application\/json(?:;|$)/i.test(request.headers.get('content-type') || ''), 'Ожидался JSON-запрос.', 415);
  const bytes = await readBytes(request, 16_384);
  let result;
  try {
    result = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    requireValue(false, 'Некорректный JSON-запрос.');
  }
  requireValue(result && typeof result === 'object' && !Array.isArray(result), 'Ожидался JSON-объект.');
  return result;
}

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function handle(request, context) {
  try {
    const { path } = await context.params;
    const url = new URL(request.url);
    const method = request.method;
    const origin = request.headers.get('origin');
    if (method === 'POST' && origin) {
      const appOrigin = httpOrigin(process.env.APP_ORIGIN?.trim() || url.origin);
      if (origin !== appOrigin) {
        console.warn('AlaUlu rejected POST origin', {
          expected: appOrigin?.slice(0, 255) || '(invalid APP_ORIGIN)',
          received: httpOrigin(origin) === origin ? origin.slice(0, 255) : '(invalid Origin)'
        });
        requireValue(false, 'Недопустимый источник запроса.', 403);
      }
    }
    if (method === 'GET' && path.length === 2 && path[0] === 'photos') {
      const photo = await readPhoto(pool(), path[1]);
      return new Response(photo.photo_data, { headers: { 'Content-Type': photo.photo_type, 'Cache-Control': 'public, max-age=3600' } });
    }
    const raw = request.headers.get('x-telegram-init-data');
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (raw) requireValue(token, 'Авторизация Telegram временно недоступна.', 503);
    const user = telegramUser(raw, token);
    if (raw) requireValue(user, 'Сеанс устарел. Откройте приложение заново из Telegram.', 401);
    if (!user && method === 'GET' && path.length === 1 && path[0] === 'me') return json({ user: null, profile: null });
    if (method === 'POST') requireValue(user, 'Откройте AlaUlu в Telegram, чтобы продолжить.', 401);
    if (method === 'POST' && path.length === 1 && path[0] === 'photo') {
      const bytes = await readBytes(request, 800_000);
      return json(await savePhoto(pool(), user, request.headers.get('content-type'), bytes));
    }
    return json(await beauty(pool(), { method, path, query: url.searchParams, user, body: () => readBody(request) }));
  } catch (error) {
    if (!error.status) console.error('AlaUlu database or API error:', error.code || error.name);
    return json({ error: error.publicMessage || 'Не удалось выполнить запрос. Попробуйте ещё раз.' }, error.status || 500);
  }
}

export { handle as GET, handle as POST };
