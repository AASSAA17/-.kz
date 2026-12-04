import { comparisonSettings, comparisonIds } from './comparison.mjs';

// Only public shoot conditions travel in links; never copy arbitrary query values.
export function briefSettings(search, today, lastDate, tomorrow) {
  const params = new URLSearchParams(search);
  const base = comparisonSettings(params, today, lastDate);
  return { ...base, date: base.date || tomorrow,
    budget: params.has('budget') ? base.budget : 30000,
    time: /^(09|1\d|20):00$/.test(params.get('time') || '') ? params.get('time') : '',
    quiet: params.get('quiet') === 'true', demo: params.get('demo') === 'true' };
}
export function briefQuery(value) {
  return new URLSearchParams({ date: value.date, duration: value.duration, crew: value.crew,
    budget: value.budget, ...(value.time ? { time: value.time } : {}),
    ...(value.quiet ? { quiet: 'true' } : {}), ...(value.demo ? { demo: 'true' } : {}) });
}
export function briefComparison(value, selected) {
  const query = briefQuery(value); query.set('locations', comparisonIds(selected).join(','));
  query.set('from', 'brief'); return '/compare?' + query;
}
export function briefExplanation(location, criteria, time) {
  const compromises = [];
  if (criteria.budget && location.total > criteria.budget) compromises.push(`На ${new Intl.NumberFormat('ru-KZ').format(location.total-criteria.budget)} ₸ выше бюджета`);
  if (criteria.quiet && location.quiet !== 'confirmed') compromises.push(location.quiet === 'no' ? 'Владелец указал: тишины нет' : 'Тишина не подтверждена владельцем');
  if (criteria.time && time !== criteria.time) compromises.push(`Вместо ${criteria.time} выбрано ${time}`);
  return { exact: !compromises.length, compromises,
    reasons: [`Есть ${criteria.duration} ч. подряд ${criteria.date} в ${time}`, `Команда ${criteria.crew} чел., вместимость ${location.capacity}`, `${location.price} ₸ × ${criteria.duration} ч. = ${location.total} ₸`, location.quiet === 'confirmed' ? 'Тишина подтверждена владельцем' : location.quiet === 'no' ? 'Тишины нет' : 'Тишина не подтверждена владельцем'] };
}
