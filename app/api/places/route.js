import { findCity } from '../../../lib/cities.js';
import { hasCoordinates } from '../../../lib/places.js';
import { telegramUser } from '../../../server/auth.js';

export const runtime = 'nodejs';

function reply(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(request) {
  const user = telegramUser(request.headers.get('x-telegram-init-data'), process.env.TELEGRAM_BOT_TOKEN);
  if (!user) return reply({ error: 'Откройте AlaUluCar в Telegram, чтобы искать адреса.' }, 401);
  if (!process.env.GEOAPIFY_API_KEY) return reply({ places: [] });
  const { searchParams } = new URL(request.url);
  const query = searchParams.get('q')?.trim() || '';
  const city = findCity(searchParams.get('city'))?.name;
  const reverse = searchParams.has('lat') && searchParams.has('lon');
  const point = { lat: Number(searchParams.get('lat')), lon: Number(searchParams.get('lon')) };
  if (reverse ? !hasCoordinates(point) : query.length < 3 || query.length > 150) return reply({ error: 'Проверьте адрес или точку на карте.' }, 400);

  const url = new URL(reverse ? 'https://api.geoapify.com/v1/geocode/reverse' : 'https://api.geoapify.com/v1/geocode/autocomplete');
  url.search = new URLSearchParams({ lang: 'ru', format: 'json', limit: reverse ? 1 : 6, apiKey: process.env.GEOAPIFY_API_KEY });
  if (reverse) {
    url.searchParams.set('lat', String(point.lat));
    url.searchParams.set('lon', String(point.lon));
  } else {
    url.searchParams.set('text', city ? `${query}, ${city}` : query);
    url.searchParams.set('filter', 'countrycode:ru');
  }

  try {
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(4500) });
    if (!response.ok) throw new Error('Geocoder unavailable');
    const { results } = await response.json();
    const places = (results || []).flatMap(result => {
      if (result.country_code !== 'ru') return [];
      const match = [result.city, result.town, result.village, result.municipality, result.name].map(findCity).find(Boolean);
      const location = { lat: result.lat, lon: result.lon };
      const address = result.formatted?.slice(0, 150);
      return address && hasCoordinates(location) ? [{ ...location, city: match?.name || '', address }] : [];
    });
    return reply({ places });
  } catch {
    return reply({ error: 'Подсказки адресов временно недоступны. Адрес можно ввести вручную.' }, 502);
  }
}
