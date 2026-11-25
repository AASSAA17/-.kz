import React, { useEffect, useState } from "react";
import { api, astanaDate, dateLabel } from "./lib";
import { Icon } from "./ui";
import { moveBookingDate, nearbyTimes, validBookingDate } from "./booking-flow.mjs";

const weekday = (date) => new Date(`${date}T12:00:00Z`).toLocaleDateString("ru-RU", { weekday: "short", timeZone: "UTC" });
export default function AvailabilityCalendar({ locationId, date, duration, revision, target, showAlternatives, onDate, onAlternative }) {
  const validDate = validBookingDate(date, astanaDate(), astanaDate(90));
  const [anchor, setAnchor] = useState(validDate ? date : astanaDate(1));
  const [response, setResponse] = useState(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (validDate && (date < anchor || date > moveBookingDate(anchor, 6))) setAnchor(date);
  }, [date]);
  const query = new URLSearchParams({ date: anchor, duration, locations: locationId }).toString();
  const current = response?.query === query && response.revision === revision && response.retry === retry ? response : null;
  const days = current?.data?.locations[0]?.schedule;
  useEffect(() => {
    const controller = new AbortController();
    api(`/locations/week?${query}`, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setResponse({ query, revision, retry, data }); })
      .catch((error) => { if (!controller.signal.aborted) setResponse({ query, revision, retry, error: error.message }); });
    return () => controller.abort();
  }, [query, revision, retry]);
  function move(offset) {
    const next = moveBookingDate(anchor, offset);
    setAnchor(next < astanaDate() ? astanaDate() : next > astanaDate(90) ? astanaDate(90) : next);
  }
  const alternatives = showAlternatives && days ? nearbyTimes(days, target, duration) : [];
  return <div className="availability-calendar">
    <div className="availability-week-heading"><strong><Icon name="calendar" size={14} /> Свободные дни</strong><div><button type="button" aria-label="Предыдущие даты" disabled={anchor <= astanaDate()} onClick={() => move(-7)}><Icon name="left" size={15} /></button><span>{new Date(`${anchor}T12:00:00Z`).toLocaleDateString("ru-RU", { month: "short", day: "numeric", timeZone: "UTC" })}</span><button type="button" aria-label="Следующие даты" disabled={anchor >= astanaDate(90)} onClick={() => move(7)}><Icon name="right" size={15} /></button></div></div>
    {!current ? <div className="availability-week-loading" role="status">Проверяем неделю…</div> : current.error ? <div className="availability-week-error"><p>{current.error}</p><button type="button" className="text-link" onClick={() => setRetry((n) => n + 1)}>Повторить проверку недели</button></div> : <><div className="availability-days" aria-label="Доступность на неделю">{days.map((day) => <button type="button" key={day.date} aria-pressed={day.date === date} aria-label={`${dateLabel(day.date)}: ${day.times.length} свободных вариантов`} className={!day.times.length ? "full" : ""} onClick={() => onDate(day.date)}><span>{weekday(day.date)}</span><strong>{Number(day.date.slice(-2))}</strong><small>{day.times.length ? `${day.times.length} вар.` : "нет мест"}</small></button>)}</div><p className="availability-week-note">Для аренды на {duration} ч · число вариантов начала, время Астаны</p>
      {showAlternatives && <div className="availability-alternatives"><div><Icon name="spark" size={17} /><strong>{target.time ? "Можно попробовать рядом" : "Другие свободные варианты"}</strong></div>{alternatives.length ? <><p>Та же площадка, {duration} ч аренды. Доступность проверим при выборе.</p><div>{alternatives.map((slot) => <button type="button" key={`${slot.date}/${slot.time}`} onClick={() => onAlternative(slot)}><span>{new Date(`${slot.date}T12:00:00Z`).toLocaleDateString("ru-RU", { day: "numeric", month: "short", timeZone: "UTC" })}</span><strong>{slot.time} — {slot.end}</strong><Icon name="arrow" size={14} /></button>)}</div></> : <p>В этой неделе других вариантов нет. Переключите даты или сократите длительность.</p>}</div>}
    </>}
  </div>;
}
