import React, { useRef, useState } from 'react';
import { api, astanaDate, dateLabel, locationImage, money } from './lib';
import { ErrorBox, Link } from './ui';
import './marketplace.css';

export default function BriefSearch({ selected, toggleCompare }) {
  const [result, setResult] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [times, setTimes] = useState({}); const controller = useRef(null), heading = useRef(null);
  async function search(e) {
    e.preventDefault(); controller.current?.abort(); const current = new AbortController(); controller.current = current;
    const values = new FormData(e.currentTarget), params = new URLSearchParams();
    for (const [key,value] of values) params.set(key,value);
    setBusy(true); setError(''); setResult(null); setTimes({});
    try { const next = await api('/brief?' + params, { signal: current.signal }); if (!current.signal.aborted) { setResult(next); requestAnimationFrame(() => heading.current?.focus()); } }
    catch (e) { if (!current.signal.aborted) setError(e.message); }
    finally { if (!current.signal.aborted) setBusy(false); }
  }
  React.useEffect(() => () => controller.current?.abort(), []);
  return <section className="marketplace section brief-page">
    <div className="market-hero"><div><span className="eyebrow">СЪЁМКА НАЧИНАЕТСЯ С ИДЕИ</span><h1>Расскажите задачу.<br /><em>Найдите своё место.</em></h1><p>До трёх площадок, свободное время и полная цена. Сразу видно, что подходит и где придётся договориться с собой.</p></div><span className="market-mark" aria-hidden="true">03<span>варианта вместо<br />бесконечного поиска</span></span></div>
    <form className="market-panel brief-form" onSubmit={search}><div className="brief-fields"><label className="field">Дата съёмки<input name="date" type="date" min={astanaDate()} max={astanaDate(90)} required defaultValue={astanaDate(1)} /></label><label className="field">Длительность<select name="duration" defaultValue="2">{Array.from({ length: 8 },(_,i) => <option value={i+1} key={i}>{i+1} ч.</option>)}</select></label><label className="field">Нас человек<input name="crew" type="number" min="1" max="25" required defaultValue="4" /></label><label className="field">Бюджет за всё, ₸<input name="budget" type="number" min="0" max="9999999" defaultValue="30000" required /></label><label className="field">Желаемое начало<select name="time" defaultValue=""><option value="">Любое время</option>{Array.from({ length: 12 },(_,i) => { const t = String(i+9).padStart(2,'0')+':00'; return <option key={t}>{t}</option>; })}</select></label></div>
      <div className="brief-bottom"><div><label className="check"><input name="quiet" type="checkbox" value="true" /> Нужна тишина для записи речи</label><label className="check"><input name="demo" type="checkbox" value="true" /> Показать образцы карточек</label><p className="panel-note">Астана. Бюджет 0 — без ограничения. Покажем свободные часы и полную стоимость аренды.</p></div><button className="button primary" disabled={busy}>{busy ? 'Проверяем часы…' : 'Найти площадку →'}</button></div>
    </form>{error && <ErrorBox>{error}</ErrorBox>}
    {result && <><div className="market-heading"><div><span className="eyebrow">{dateLabel(result.criteria.date).toUpperCase()}</span><h2 ref={heading} tabIndex="-1">{result.exactCount ? 'Подходит под ваш бриф' : result.locations.length ? 'Точного совпадения нет. Вот компромиссы' : 'На эту дату вариантов нет'}</h2></div><span>{result.locations.length} из 3 возможных вариантов</span></div>
      {!result.locations.length && <div className="market-panel"><h3>Попробуйте другую дату или условия</h3><p>Показываем только опубликованные площадки с открытой сменой. Чтобы познакомиться с сервисом до подключения владельцев, включите образцы карточек.</p><Link className="text-link" to="/owner">Разместить свою локацию →</Link></div>}
      <div className="brief-results">{result.locations.map((l,i) => { const time = times[l.id] || l.time; const href = '/locations/' + l.id + '?' + new URLSearchParams({ date: result.criteria.date, duration: result.criteria.duration, time, crew: result.criteria.crew, budget: result.criteria.budget }) + '#booking'; return <article className="market-panel brief-result" key={l.id}><div className="brief-photo"><img src={locationImage(l)} alt={l.name} /><span>0{i+1}</span>{l.demo && <small>Образец карточки</small>}</div><div className="brief-result-content"><span className="eyebrow">{l.exact ? 'СОВПАДЕНИЕ ПО УСЛОВИЯМ' : 'ЕСТЬ КОМПРОМИСС'}</span><h3>{l.name}</h3><p>{l.type}, {l.address}</p><div className="brief-total"><b>{money(l.total)}</b><span>за все {result.criteria.duration} ч.</span></div><ul>{l.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>{l.compromises.length > 0 && <div className="brief-compromises"><strong>Что отличается от брифа</strong>{l.compromises.map(c => <p key={c}>{c}</p>)}</div>}<label className="field">Свободное начало<select value={time} onChange={e => setTimes({ ...times, [l.id]: e.target.value })}>{l.times.map(t => <option key={t}>{t}</option>)}</select></label><div className="market-actions"><Link className="button primary" to={href}>Выбрать и отправить заявку</Link><button className="button" aria-pressed={selected.includes(l.id)} disabled={!selected.includes(l.id) && selected.length >= 3} onClick={() => toggleCompare(l.id)}>{selected.includes(l.id) ? 'В сравнении' : 'Сравнить'}</button></div></div></article>; })}</div>
      {selected.length > 0 && <Link className="button" to="/compare">Открыть сравнение ({selected.length})</Link>}<p className="panel-note">Проверено {new Date(result.checkedAt).toLocaleTimeString('ru-RU',{ timeZone: 'Asia/Almaty' })} по Астане. Финальная проверка — при отправке заявки. Подтверждение тишины — заявление владельца, а не акустическое измерение.</p>
    </>}
  </section>;
}
