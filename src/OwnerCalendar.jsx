import React, { useEffect, useRef, useState } from 'react';
import { astanaDate, dateLabel } from './lib';
import { moveBookingDate } from './booking-flow.mjs';
import { calendarDate, calendarStates, ownerWeek } from './owner-calendar.mjs';
import { ErrorBox, Icon } from './ui';
import './owner-calendar.css';

const shortDate = value => new Date(value + 'T12:00:00Z').toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
export default function OwnerCalendar({ locationId, data, busy, save, showBookings }) {
  const today = astanaDate(), last = astanaDate(90);
  const [date, setDate] = useState(() => calendarDate(window.location.search, today, last));
  const [dates, setDates] = useState([]), [startTime, setStart] = useState('09:00'), [endTime, setEnd] = useState('21:00');
  const [notice, setNotice] = useState(''), [error, setError] = useState('');
  const feedback = useRef(null);
  const days = ownerWeek({ locationId, date, ...data }), selected = days.find(d => d.date === date);
  useEffect(() => {
    const url = new URL(window.location.href); url.searchParams.set('calendar', date); url.searchParams.set('location', locationId);
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  }, [date, locationId]);
  function choose(next) { setDate(next < today ? today : next > last ? last : next); setNotice(''); }
  function move(offset) { choose(moveBookingDate(date, offset)); setDates([]); }
  const availableDates = days.filter(d => d.date >= today && d.date <= last && Date.parse(`${d.date}T${startTime}:00+05:00`) > Date.now()).map(d => d.date);
  const chosen = dates.filter(d => availableDates.includes(d));
  const replaced = chosen.filter(d => data.windows.some(w => w.location_id === locationId && w.date === d));
  async function submit(e) {
    e.preventDefault(); setNotice(''); setError('');
    const result = await save({ dates: chosen, startTime, endTime });
    if (result?.ok) { setNotice(`Расписание сохранено. Обновлено дат: ${chosen.length}.`); setDates([]); }
    else setError(result?.error || 'Расписание не сохранено. Повторите попытку.');
    requestAnimationFrame(() => feedback.current?.focus());
  }
  return <div className="owner-week-workspace">
    <div className="owner-week-toolbar"><div><h3>Неделя перед глазами</h3><p>Время Астаны. Одна ячейка соответствует часу.</p></div><div><button type="button" className="button" disabled={busy || days[0].date <= today} aria-label="Предыдущая неделя" onClick={() => move(-7)}><Icon name="left" /></button><button type="button" className="button" disabled={busy} onClick={() => { choose(today); setDates([]); }}>Сегодня</button><button type="button" className="button" disabled={busy || days[6].date >= last} aria-label="Следующая неделя" onClick={() => move(7)}><Icon name="right" /></button></div></div>
    <p className="owner-week-range" role="status">{shortDate(days[0].date)} по {shortDate(days[6].date)}</p>
    <div className="owner-week-layout"><div>
      <div className="owner-week-axis" aria-hidden="true"><span>09</span><span>12</span><span>15</span><span>18</span><span>21</span></div>
      <div className="owner-week-days" aria-label="Расписание недели">{days.map(day => <button type="button" key={day.date} className="owner-week-day" aria-pressed={day.date === date} aria-label={`${shortDate(day.date)} ${day.shift ? `Смена ${day.shift.start_time} до ${day.shift.end_time}.` : 'Смена закрыта.'} Свободно ${day.freeHours} ч.`} disabled={busy || day.date < today || day.date > last} onClick={() => choose(day.date)}><span><strong>{shortDate(day.date)}</strong><small>{day.shift ? `${day.shift.start_time} до ${day.shift.end_time}` : 'Смена закрыта'}</small></span><span className="owner-week-track" aria-hidden="true">{day.slots.map(slot => <span key={slot.time} className={'owner-hour state-' + slot.state} title={`${slot.time}: ${calendarStates[slot.state]}`}></span>)}</span><span className="owner-week-free">{day.freeHours ? `${day.freeHours} ч свободно` : 'Нет свободных часов'}</span></button>)}</div>
      <div className="owner-week-legend">{['free','confirmed','pending','blocked','closed','elapsed'].map(state => <span key={state}><i className={'owner-hour state-' + state} aria-hidden="true" />{calendarStates[state]}</span>)}</div>
      <section className="owner-day-agenda" aria-labelledby="owner-day-title"><h3 id="owner-day-title">{dateLabel(date)}</h3><p>{selected.freeHours ? `Доступно для начала аренды: ${selected.freeHours} отдельных часов. Длинные интервалы клиент проверяет при бронировании.` : 'Свободных часов нет. Откройте смену или проверьте занятые интервалы.'}</p>{selected.events.length ? <ul>{selected.events.map(event => <li key={event.kind + event.id}><time>{event.startTime} до {event.endTime}</time><span><strong>{calendarStates[event.kind]}</strong><span>{event.title}</span></span></li>)}</ul> : <p className="owner-week-empty">На выбранный день нет действующих заявок и блокировок.</p>}<button type="button" className="button" disabled={busy} onClick={() => showBookings(date)}>Заявки за этот день<Icon name="arrow" /></button></section>
    </div><form className="owner-week-form" onSubmit={submit}><h3>Открыть несколько дней</h3><p>Выберите дни и общие часы. Расписание применяется ко всем выбранным датам сразу.</p><div className="market-two"><label className="field">Начало смены<select value={startTime} disabled={busy} onChange={e => { setStart(e.target.value); if (e.target.value >= endTime) setEnd(String(Number(e.target.value.slice(0,2)) + 1).padStart(2,'0') + ':00'); }}>{Array.from({length:12},(_,i) => String(i+9).padStart(2,'0')+':00').map(t => <option key={t}>{t}</option>)}</select></label><label className="field">Конец смены<select value={endTime} disabled={busy} onChange={e => setEnd(e.target.value)}>{Array.from({length:21-Number(startTime.slice(0,2))},(_,i) => String(i+Number(startTime.slice(0,2))+1).padStart(2,'0')+':00').map(t => <option key={t}>{t}</option>)}</select></label></div>
      <fieldset disabled={busy}><legend>Даты этой недели</legend><div className="owner-week-selection">{days.filter(day => day.date >= today && day.date <= last).map(day => <label key={day.date}><input type="checkbox" checked={chosen.includes(day.date)} disabled={!availableDates.includes(day.date)} onChange={e => { setDates(e.target.checked ? [...chosen,day.date] : chosen.filter(d => d !== day.date)); setNotice(''); }} /><span>{shortDate(day.date)}</span></label>)}</div></fieldset>
      <button type="button" className="text-link" disabled={busy || !availableDates.length} onClick={() => { setDates(chosen.length === availableDates.length ? [] : availableDates); setNotice(''); }}>{chosen.length && chosen.length === availableDates.length ? 'Снять выбор дат' : 'Выбрать все доступные даты'}</button>
      <p className="owner-week-preview" role="status">{chosen.length ? `Выбрано дат: ${chosen.length}. Часы: ${startTime} до ${endTime}.` : 'Выберите хотя бы одну дату.'}{replaced.length > 0 && ` Смен с заменой часов: ${replaced.length}.`}</p>
      <p className="owner-week-note">Брони и блокировки сохранятся. Если новые часы исключают действующую заявку, не изменится ни одна дата. Прошедшее начало смены недоступно.</p>
      <button type="submit" className="button primary" disabled={busy || !chosen.length}>{busy ? 'Сохраняем…' : 'Применить расписание'}<Icon name="check" /></button><div ref={feedback} tabIndex={-1}><ErrorBox>{error}</ErrorBox>{notice && <p className="notice" role="status">{notice}</p>}</div>
    </form></div>
  </div>;
}
