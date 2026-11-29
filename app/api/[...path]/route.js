import { telegramUser } from '../../../server/auth.js';
import { marketplace, requireValue } from '../../../server/marketplace.js';
import { pool } from '../../../server/postgres.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const maxBody = 16_384;

async function readBody(request) {
  requireValue(/^application\/json(?:;|$)/i.test(request.headers.get('content-type') || ''), 'Ожидался JSON-запрос.', 415);
  requireValue(request.body && Number(request.headers.get('content-length') || 0) <= maxBody, 'Запрос слишком большой.', 413);
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let raw = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBody) {
        await reader.cancel();
        requireValue(false, 'Запрос слишком большой.', 413);
      }
      raw += decoder.decode(value, { stream: true });
    }
    const result = JSON.parse(raw + decoder.decode());
    requireValue(result && typeof result === 'object' && !Array.isArray(result), 'Ожидался JSON-объект.');
    return result;
  } catch (error) {
    if (error.status) throw error;
    requireValue(false, 'Некорректный JSON-запрос.');
  } finally {
    reader.releaseLock();
  }
}

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function handle(request, context) {
  try {
    const { path } = await context.params;
    const url = new URL(request.url);
    const origin = request.headers.get('origin');
    const appOrigin = process.env.APP_ORIGIN || url.origin;
    if (request.method === 'POST' && origin) requireValue(origin === appOrigin, 'Недопустимый источник запроса.', 403);
    const raw = request.headers.get('x-telegram-init-data');
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (raw) requireValue(token, 'Авторизация Telegram временно недоступна.', 503);
    const user = telegramUser(raw, token);
    if (raw) requireValue(user, 'Сеанс устарел. Откройте приложение заново из Telegram.', 401);
    if (!user && request.method === 'GET' && path.length === 1 && path[0] === 'profile') return json({ user: null });
    if (request.method === 'POST') requireValue(user, 'Откройте AlaUluCar в Telegram, чтобы продолжить.', 401);
    return json(await marketplace(pool(), { method: request.method, path, query: url.searchParams, user, body: () => readBody(request) }));
  } catch (error) {
    if (!error.status) console.error('AlaUluCar database or API error:', error.code || error.name);
    return json({ error: error.publicMessage || 'Не удалось выполнить запрос. Попробуйте ещё раз.' }, error.status || 500);
  }
}

export { handle as GET, handle as POST };
