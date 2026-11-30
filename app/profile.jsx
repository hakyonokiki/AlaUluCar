'use client';

import { useEffect, useRef, useState } from 'react';
import { experienceOptions, experienceText, maxExperienceMonths, profileExperience } from '../lib/experience.js';
import { specialties, specialtyLabel } from '../lib/specialties.js';
import { Avatar, ErrorNotice, Experience, Field, Rating, roles } from './beauty-ui.jsx';
import { Icon } from './icons.jsx';
import { useAction } from './use-action.js';

async function resizePhoto(file) {
  if (!file.type.startsWith('image/') || file.size > 15_000_000) throw new Error('Выберите изображение размером до 15 МБ.');
  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    const scale = Math.min(1, 768 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const drawing = canvas.getContext('2d');
    if (!drawing) throw new Error('Не удалось подготовить изображение.');
    drawing.fillStyle = '#fff';
    drawing.fillRect(0, 0, canvas.width, canvas.height);
    drawing.drawImage(image, 0, 0, canvas.width, canvas.height);
    const bytes = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.86));
    if (!bytes || bytes.size > 800000) throw new Error('Попробуйте выбрать фото меньшего размера.');
    return bytes;
  } catch (cause) {
    if (cause.name === 'EncodingError') throw new Error('Не удалось открыть фото. Попробуйте JPG, PNG или WebP.');
    throw cause;
  } finally {
    URL.revokeObjectURL(source);
  }
}

const wizardTitles = {
  master: ['Имя и фото', 'Специализация', 'Опыт работы', 'О себе'],
  salon: ['Название и фото', 'Адрес салона', 'О салоне']
};

export function ProfileForm({ api, user, profile, role, step, onStep, onDone, onSaving }) {
  const master = role === 'master';
  const titles = wizardTitles[role];
  const last = step === titles.length - 1;
  const heading = useRef(null);
  const [draft, setDraft] = useState(() => ({
    name: profile?.name || (master ? user?.name || '' : ''),
    specialties: profile?.specialties || [],
    extraSkills: profile?.extra_skills || (profile?.specialties?.length ? '' : profile?.skills || ''),
    experienceMonths: profileExperience(profile) ?? 0,
    address: profile?.address || '',
    description: profile?.description || ''
  }));
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [stepError, setStepError] = useState('');
  const [saveLabel, setSaveLabel] = useState('Сохраняем профиль');
  const experienceLabel = experienceText(draft.experienceMonths);

  useEffect(() => {
    window.scrollTo({ top: 0 });
    heading.current?.focus({ preventScroll: true });
  }, [step]);
  useEffect(() => {
    if (!file) { setPreview(''); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const sending = useAction(async () => {
    onSaving(true);
    try {
      setSaveLabel(file ? 'Готовим фото' : 'Сохраняем профиль');
      const bytes = file && await resizePhoto(file);
      setSaveLabel('Сохраняем профиль');
      const saved = await api('me', { ...draft, role });
      if (!bytes) { onDone(saved); return; }
      setSaveLabel('Загружаем фото');
      let withPhoto;
      try {
        withPhoto = await api('photo', bytes);
      } catch {
        onDone(saved, 'Профиль сохранён. Фото можно загрузить в разделе «Редактировать профиль».');
        return;
      }
      onDone(withPhoto);
    } finally {
      onSaving(false);
    }
  });

  function update(name, value) {
    setStepError('');
    setDraft(current => ({ ...current, [name]: value }));
  }

  function toggle(id) {
    update('specialties', draft.specialties.includes(id) ? draft.specialties.filter(item => item !== id) : [...draft.specialties, id]);
  }

  function next(event) {
    event.preventDefault();
    if (step === 0 && draft.name.trim().length < 2) { setStepError('Введите имя или название длиной от двух символов.'); return; }
    if (step === 1 && master && !draft.specialties.length && draft.extraSkills.trim().length < 2) { setStepError('Выберите специализацию или добавьте свои навыки.'); return; }
    if (step === 1 && !master && draft.address.trim().length < 3) { setStepError('Укажите адрес салона.'); return; }
    if (last) { sending.run(); return; }
    setStepError('');
    onStep(step + 1);
  }

  return <div className="form-page wizard">
    <div className="wizard-progress">
      <span>{profile ? 'Редактирование профиля' : 'Создание профиля'}</span><span>Шаг {step + 1} из {titles.length}</span>
      <progress value={step + 1} max={titles.length} aria-label={`Шаг ${step + 1} из ${titles.length}`} />
    </div>
    <h1 ref={heading} tabIndex={-1}>{titles[step]}</h1>
    <form className="panel form-panel" onSubmit={next}>
      <fieldset className="wizard-fields" disabled={sending.busy}>
        {step === 0 && <>
          <div className="photo-field"><Avatar name={draft.name} src={preview || profile?.photo || user?.photo} large />
            <label className="button secondary upload"><Icon name="picture" size={20} /><span>{file ? 'Выбрать другое фото' : 'Добавить фото'}</span>
              <input aria-label="Загрузить фото профиля" type="file" accept="image/jpeg,image/png,image/webp" onChange={event => setFile(event.target.files[0] || null)} />
            </label></div>
          <Field name="name" label={master ? 'Имя мастера' : 'Название салона'} required minLength={2} maxLength={100} value={draft.name} onChange={event => update('name', event.target.value)} />
        </>}
        {step === 1 && (master ? <>
          <div className="specialty-list" role="group" aria-label="Специализации и навыки">
            {specialties.map(([id, title]) => <button type="button" className="specialty" key={id} aria-pressed={draft.specialties.includes(id)} onClick={() => toggle(id)}>
              {draft.specialties.includes(id) ? <Icon name="check" size={16} /> : null}{title}
            </button>)}
          </div>
          <Field name="extraSkills" label="Другие навыки" multiline maxLength={500} value={draft.extraSkills} onChange={event => update('extraSkills', event.target.value)} placeholder="Укажите то, чего нет в списке" />
        </> : <Field name="address" label="Адрес салона" required minLength={3} maxLength={200} value={draft.address} onChange={event => update('address', event.target.value)} placeholder="Москва, улица и номер дома" />)}
        {step === 2 && master && <label className="experience-control">
          <span>Стаж</span><output htmlFor="profile-experience">{experienceLabel}</output>
          <input id="profile-experience" aria-label="Стаж" aria-valuetext={experienceLabel} type="range" min="0"
            max={experienceOptions.length - 1} step="1" value={experienceOptions.indexOf(draft.experienceMonths)}
            onChange={event => update('experienceMonths', experienceOptions[event.target.valueAsNumber])} />
          <span className="range-labels" aria-hidden="true"><span>Без опыта</span><span>1 год</span><span>{experienceText(maxExperienceMonths)}</span></span>
        </label>}
        {last && <Field name="description" label={master ? 'Расскажите о себе' : 'Расскажите о салоне'} multiline maxLength={1000} value={draft.description} onChange={event => update('description', event.target.value)} placeholder={master ? 'С чем любите работать и какие смены ищете' : 'Как устроена работа в вашем салоне'} />}
      </fieldset>
      <ErrorNotice message={stepError || sending.error} />
      <button className="button primary wizard-next" disabled={sending.busy}>
        {sending.busy && <span className="spinner" aria-hidden="true" />}
        {sending.busy ? <span role="status">{saveLabel}</span> : last ? 'Сохранить профиль' : 'Продолжить'}
      </button>
    </form>
  </div>;
}

const reviewDate = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeZone: 'Europe/Moscow' });

function ReviewList({ reviews, written }) {
  if (!reviews?.length) return <p className="muted">{written ? 'Вы пока не оставляли отзывов.' : 'Пока без отзывов.'}</p>;
  return <div className="reviews">{reviews.map(review => {
    const name = written ? review.target : review.author;
    return <article key={review.application_id}>
      <div><Avatar name={name} src={review.photo} /><strong>{name}</strong>
        <span className="rating" aria-label={`Оценка ${review.stars} из 5`}><Icon name="star" size={16} />{review.stars}</span>
        <time dateTime={review.created_at}>{reviewDate.format(new Date(review.created_at))}</time>
      </div>
      <p className="multiline">{review.comment}</p>
    </article>;
  })}</div>;
}

export function PublicProfile({ data, edit, work, preview }) {
  const [reviewTab, setReviewTab] = useState('received');
  const selected = data.specialties?.map(specialtyLabel).filter(Boolean) || [];
  const extra = selected.length ? data.extra_skills : data.skills;
  const written = reviewTab === 'written';
  return <section className="detail-page">
    <div className="profile-head panel"><Avatar name={data.name} src={data.photo} large /><div>
      <p className="eyebrow">{roles[data.role]}</p><h1>{data.name}</h1>
      <div className="profile-meta"><Rating value={data.rating} count={data.review_count} /><Experience profile={data} /></div>
    </div></div>
    {edit && <div className="profile-actions">
      <button className="button primary" type="button" onClick={edit}>Редактировать профиль</button>
      <button className="button secondary" type="button" onClick={preview}>Как видят другие</button>
      <button className="button secondary" type="button" onClick={work}>Мои смены</button>
    </div>}
    {(data.address || data.description || selected.length > 0 || extra) && <div className="panel details">
      {data.address && <p className="with-icon"><Icon name="pin" size={19} />{data.address}</p>}
      {(selected.length > 0 || extra) && <><h2>Специализация</h2>
        {selected.length > 0 && <ul className="profile-specialties">{selected.map(item => <li key={item}>{item}</li>)}</ul>}
        {extra && <p className="multiline">{extra}</p>}
      </>}
      {data.description && <><h2>{data.role === 'master' ? 'О себе' : 'О салоне'}</h2><p className="multiline">{data.description}</p></>}
    </div>}
    <div className="panel details" aria-label="Отзывы">
      <h2>Отзывы</h2>
      {edit && <div className="tabs review-tabs" role="group" aria-label="Виды отзывов">
        <button type="button" aria-pressed={!written} onClick={() => setReviewTab('received')}>Обо мне</button>
        <button type="button" aria-pressed={written} onClick={() => setReviewTab('written')}>Я оставил</button>
      </div>}
      <ReviewList reviews={edit && written ? data.written_reviews : data.reviews} written={edit && written} />
    </div>
  </section>;
}
