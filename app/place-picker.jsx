import { useEffect, useRef, useState } from 'react';
import { cities } from '../lib/cities.js';
import { cityFromText, getCenter, hasCoordinates, nearbyCity, readStoredList } from '../lib/places.js';
import { Icon } from './icons.jsx';
import { Button, CityOptions, api } from './ui.jsx';

const defaultCenter = [57.6, 50.8];
export const savedPlacesKey = 'alaulucar.place-history.v1';

function MapPicker({ initial, city, onChange, onError }) {
  const container = useRef(null);
  const handlers = useRef({ onChange, onError });
  const center = initial && [initial.lat, initial.lon] || getCenter(city);
  const [lat, lon] = center || defaultCenter;
  const zoom = initial ? 15 : center ? 12 : 4;
  useEffect(() => { handlers.current = { onChange, onError }; }, [onChange, onError]);

  useEffect(() => {
    let cancelled = false;
    let map;
    let observer;
    import('leaflet').then(({ default: L }) => {
      if (cancelled || !container.current) return;
      map = L.map(container.current, { minZoom: 3, maxZoom: 19, scrollWheelZoom: false, worldCopyJump: true, zoomControl: false }).setView([lat, lon], zoom);
      L.control.zoom({ position: 'bottomleft', zoomInTitle: 'Приблизить', zoomOutTitle: 'Отдалить' }).addTo(map);
      let loaded = false;
      let tileLoadTimer;
      const layer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        referrerPolicy: 'strict-origin',
        noWrap: true,
        maxZoom: 19
      });
      layer.on('tileload', () => { loaded = true; clearTimeout(tileLoadTimer); handlers.current.onError(''); });
      layer.on('tileerror', () => {
        if (!loaded) handlers.current.onError('Карта временно недоступна. Адрес можно сохранить вручную.');
      });
      layer.addTo(map);
      tileLoadTimer = setTimeout(() => { if (!loaded && !cancelled) handlers.current.onError('Карта временно недоступна. Адрес можно сохранить вручную.'); }, 8000);
      map.once('unload', () => clearTimeout(tileLoadTimer));
      map.on('click', event => map.panTo(event.latlng));
      map.on('moveend', () => {
        if (map.getZoom() < 10) return;
        const point = map.getCenter().wrap();
        handlers.current.onChange({ lat: point.lat, lon: point.lng });
      });
      observer = new ResizeObserver(() => map.invalidateSize({ pan: false }));
      observer.observe(container.current);
    }).catch(() => {
      if (!cancelled) handlers.current.onError('Карта временно недоступна. Адрес можно сохранить вручную.');
    });
    return () => { cancelled = true; observer?.disconnect(); map?.remove(); };
  }, [lat, lon, zoom]);

  return <div className="place-map"><div ref={container} className="map-canvas" /><span className="map-pin" aria-hidden="true"><Icon name="pin" size={29} /></span></div>;
}

function currentPosition() {
  const manager = window.Telegram?.WebApp?.LocationManager;
  const browserLocation = () => new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Геолокация недоступна.'));
    navigator.geolocation.getCurrentPosition(({ coords }) => resolve({ lat: coords.latitude, lon: coords.longitude }), reject, { timeout: 9000, maximumAge: 30000 });
  });
  if (!manager?.init) return browserLocation();
  return new Promise((resolve, reject) => {
    manager.init(() => {
      if (!manager.isLocationAvailable) { browserLocation().then(resolve, reject); return; }
      manager.getLocation(data => data ? resolve({ lat: data.latitude, lon: data.longitude }) : reject(new Error('Доступ к геолокации не предоставлен.')));
    });
  });
}

const cityPlace = city => ({ address: city, city });

export function PlacePicker({ kind, initial, skipCity, onAccept, onBack, request, geocoding }) {
  const pickup = kind === 'pickup';
  const [query, setQuery] = useState(initial?.address || '');
  const [city, setCity] = useState(initial?.city || '');
  const [recent] = useState(() => readStoredList(savedPlacesKey));
  const [remote, setRemote] = useState(null);
  const [selected, setSelected] = useState(null);
  const [point, setPoint] = useState(null);
  const [address, setAddress] = useState('');
  const [message, setMessage] = useState('');
  const [mapError, setMapError] = useState('');
  const [locating, setLocating] = useState(false);
  const normalized = query.toLowerCase().trim().replaceAll('ё', 'е');
  const typedCity = cityFromText(city)?.name || cityFromText(query)?.name || '';
  const cityCandidates = normalized ? cities.filter(name => name !== skipCity && name.toLowerCase().replaceAll('ё', 'е').includes(normalized)).slice(0, 6).map(cityPlace) : [];

  useEffect(() => {
    if (!geocoding || selected || query.trim().length < 3) return;
    const controller = new AbortController();
    const key = query + ':' + city;
    const timer = setTimeout(async () => {
      try {
        const { places } = await request(`places?${new URLSearchParams({ q: query.trim(), city: cityFromText(city)?.name || '' })}`, undefined, controller.signal);
        if (!controller.signal.aborted) setRemote({ key, places });
      } catch (error) {
        if (!controller.signal.aborted) setRemote({ key, places: [], error: error.message });
      }
    }, 400);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, city, selected, geocoding, request]);

  function choose(place) {
    if (!place.city) {
      setQuery(place.address);
      if (hasCoordinates(place)) setPoint({ lat: place.lat, lon: place.lon });
      setMessage('Укажите город, к которому относится этот адрес.');
      return;
    }
    if (place.city === skipCity) { setMessage('Выберите другой город.'); return; }
    const coords = hasCoordinates(place) ? { lat: place.lat, lon: place.lon } : null;
    setMessage('');
    setMapError('');
    setCity(place.city);
    setAddress(place.address);
    setSelected({ city: place.city, coords });
    setPoint(coords);
  }

  function manual(event) {
    event.preventDefault();
    if (!typedCity) { setMessage('Укажите город из списка.'); return; }
    choose({ city: typedCity, address: query.trim() || typedCity, ...(hasCoordinates(point) ? point : {}) });
  }

  async function locate() {
    setLocating(true);
    setMessage('');
    try {
      const location = await currentPosition();
      if (!hasCoordinates(location)) throw new Error('Не удалось определить координаты.');
      let result;
      if (geocoding) {
        try { result = (await request(`places?${new URLSearchParams(location)}`)).places[0]; }
        catch { /* The map and manual address remain usable. */ }
      }
      const guessedCity = result?.city || typedCity || nearbyCity(location);
      if (!guessedCity) {
        setPoint(location);
        setMessage('Местоположение определено. Укажите город и адрес.');
        return;
      }
      choose({ ...location, city: guessedCity, address: result?.address || guessedCity });
    } catch { setMessage('Не удалось определить местоположение. Можно ввести адрес вручную.'); }
    finally { setLocating(false); }
  }

  function returnToSearch() {
    setQuery(address);
    setSelected(null);
    setMessage('');
    setPoint(null);
  }

  function confirm() {
    if (!address.trim()) { setMessage('Укажите адрес места встречи или высадки.'); return; }
    onAccept({ city: selected.city, address: address.trim(), ...(hasCoordinates(point) ? point : {}) });
  }

  if (selected) return <section className="place-picker narrow">
    <Button icon="back" variant="quiet" className="back-button" onClick={returnToSearch}>Назад</Button>
    <h1>{pickup ? 'Уточните место посадки' : 'Уточните место высадки'}</h1>
    <label className="form-field place-address">Адрес в городе {selected.city}<input value={address} onChange={event => setAddress(event.target.value)} maxLength={150} /></label>
    <MapPicker city={selected.city} initial={selected.coords} onChange={setPoint} onError={setMapError} />
    <p className="place-note">{mapError || 'Нажмите на карту или сдвиньте её, чтобы указать точку.'}</p>
    {message && <p className="form-error" role="alert">{message}</p>}
    <div className="place-actions"><Button onClick={returnToSearch}>Другой адрес</Button><Button variant="primary" onClick={confirm}>{point ? 'Подтвердить точку' : 'Подтвердить адрес'}</Button></div>
  </section>;

  const live = remote?.key === query + ':' + city ? remote : null;
  const choices = query.trim() ? [...(live?.places || []), ...cityCandidates] : recent.filter(item => item.city !== skipCity);
  return <section className="place-picker narrow">
    {onBack && <Button variant="quiet" icon="back" className="back-button" onClick={onBack}>Назад</Button>}
    <h1>{pickup ? 'Откуда забрать пассажиров?' : 'Где высадить пассажиров?'}</h1>
    <form className="place-entry" onSubmit={manual}>
      <label className="place-input"><Icon name="search" size={23} /><span className="sr-only">Адрес</span><input value={query} onChange={event => { setQuery(event.target.value); setMessage(''); }} placeholder="Улица, дом или название места" maxLength={150} autoComplete="off" /></label>
      <Button className="location-action" icon="locate" variant="quiet" onClick={locate} disabled={locating}>{locating ? 'Определяем местоположение…' : 'Использовать моё местоположение'}</Button>
      {choices.length > 0 && <ul className="place-suggestions" aria-label={query.trim() ? 'Найденные места' : 'Недавние места'}>{choices.map((place, index) => <li key={`${place.address}-${index}`}><button type="button" onClick={() => choose(place)}><Icon name={query.trim() ? 'pin' : 'clock'} size={22} /><span>{place.address}{place.city && place.city !== place.address && <small>{place.city}</small>}</span><Icon name="chevron" size={18} /></button></li>)}</ul>}
      <label className="form-field manual-city">Город<input value={city} onChange={event => setCity(event.target.value)} list="place-cities" placeholder="Выберите из списка" maxLength={100} autoComplete="off" /></label>
      <CityOptions id="place-cities" />
      <Button type="submit" variant="primary" className="place-submit">Уточнить на карте</Button>
      {(message || live?.error) && <p className="form-error" role="alert">{message || live?.error}</p>}
    </form>
  </section>;
}
