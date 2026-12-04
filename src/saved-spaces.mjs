import { comparisonSettings } from './comparison.mjs';

export const SAVED_KEY = 'semka-saved-locations', NOTES_KEY = 'semka-saved-notes', SAVED_LIMIT = 50;
const validId = id => typeof id === 'string' && /^[a-z0-9-]{1,60}$/.test(id);
export function savedIds(value) {
  return [...new Set((Array.isArray(value) ? value : []).filter(validId))].slice(0,SAVED_LIMIT);
}
export function savedNotes(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([id,note]) => validId(id) && typeof note === 'string').slice(-SAVED_LIMIT).map(([id,note]) => [id,note.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g,'').slice(0,500)]));
}
export function updateSavedNote(notes,ids,id,text) {
  if (!ids.includes(id)) return notes;
  const entries=Object.entries({...notes,[id]:text}).sort(([a],[b])=>Number(ids.includes(a))-Number(ids.includes(b)));
  return savedNotes(Object.fromEntries(entries));
}
export function toggleFavorite(ids, id) {
  if (!validId(id)) return ids;
  if (ids.includes(id)) return ids.filter(item => item !== id);
  if (ids.length >= SAVED_LIMIT) throw new Error('Можно сохранить до 50 площадок. Уберите одну, чтобы добавить новую.');
  return [...ids,id];
}
export function savedSettings(search, today, last, tomorrow) {
  const params = new URLSearchParams(search), base = comparisonSettings(params,today,last);
  return { ...base, date: params.has('date') ? base.date : tomorrow, fits: params.get('fits') === '1',
    shared: params.has('spaces'), ids: savedIds((params.get('spaces') || '').split(',')) };
}
export function savedPath(settings, ids) {
  const query = new URLSearchParams({ date: settings.date, duration: settings.duration, crew: settings.crew, budget: settings.budget });
  if (settings.fits) query.set('fits','1');
  if (ids !== undefined) query.set('spaces',savedIds(ids).join(','));
  return '/saved?' + query;
}
export function savedFit(location, settings, times) {
  const reasons = [];
  if (location.capacity < settings.crew) reasons.push('Команда превышает вместимость');
  if (settings.budget && location.price * settings.duration > settings.budget) reasons.push('Стоимость выше бюджета');
  if (Array.isArray(times) && !times.length) reasons.push('На выбранную дату нет свободного времени');
  return { fits: Array.isArray(times) && reasons.length === 0, reasons, total: location.price * settings.duration };
}
