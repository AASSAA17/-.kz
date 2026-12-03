import React, { useEffect, useRef, useState } from "react";
import { api, astanaDate, dateLabel, money } from "./lib";
import { ErrorBox, Icon, Loading, Status } from "./ui";

const stateLabels = { confirmed: "Подтверждено", pending: "Удержание", blocked: "Закрыто", closed: 'Владелец не открыл часы', free: "Свободно", past: "Прошло" };
const shortDate = (date) => new Date(`${date}T12:00:00+05:00`).toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Almaty" });
const validDate = (date) => /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= "1000-01-01" && date <= "9998-12-31" && Number.isFinite(Date.parse(date + "T00:00:00Z")) && new Date(date + "T00:00:00Z").toISOString().slice(0, 10) === date;

export default function StudioOverview({ revision, onBooking, onBlockTime, onAuthError }) {
  const [date, setDate] = useState(astanaDate);
  const [activeDate, setActiveDate] = useState(astanaDate);
  const [response, setResponse] = useState(null);
  const [retry, setRetry] = useState(0);
  const dateInput = useRef(null);
  const current = response?.date === date && response.revision === revision && response.retry === retry ? response : null;
  const data = current?.data;
  const day = data?.days.includes(activeDate) ? activeDate : data?.days[0];
  useEffect(() => {
    const controller = new AbortController();
    api(`/admin/overview?${new URLSearchParams({ date })}`, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setResponse({ date, revision, retry, data }); })
      .catch((error) => { if (!controller.signal.aborted) { if (error.status === 401) onAuthError(); else setResponse({ date, revision, retry, error: error.message }); } });
    return () => controller.abort();
  }, [date, revision, retry]);
  function chooseDate(value) {
    setDate(value); setActiveDate(value);
    if (dateInput.current) dateInput.current.value = value;
  }
  function moveWeek(offset) {
    const next = new Date(`${date}T12:00:00Z`);
    next.setUTCDate(next.getUTCDate() + offset);
    const value = next.toISOString().slice(0, 10);
    if (validDate(value)) chooseDate(value);
  }
  return <div className="studio-overview">
    <div className="studio-range"><div><span className="eyebrow">Ритм вашей студии</span><h3>Семь дней. Весь график.</h3><p>Съёмки, удержания и закрытое время в одном расписании.</p></div><div className="studio-range-controls"><button className="button" aria-label="Предыдущие семь дней" onClick={() => moveWeek(-7)}><Icon name="left" size={17} /></button><label>Начало периода<input ref={dateInput} aria-label="Начало периода" type="date" defaultValue={date} min="1000-01-01" max="9998-12-31" onChange={(e) => { if (validDate(e.target.value)) chooseDate(e.target.value); }} onBlur={(e) => { if (!validDate(e.target.value)) e.target.value = date; }} /></label><button className="button" aria-label="Следующие семь дней" onClick={() => moveWeek(7)}><Icon name="right" size={17} /></button><button className="button" onClick={() => chooseDate(astanaDate())}>Сегодня</button></div></div>
    {!current ? <Loading text="Собираем загрузку студии…" /> : current.error ? <><ErrorBox>{current.error}</ErrorBox><button className="button" onClick={() => setRetry((n) => n + 1)}>Повторить загрузку</button></> : <>
      <div className="studio-metrics">
        <div><span><Icon name="check" size={16} /> Подтверждено</span><strong>{data.metrics.confirmedHours}<small> ч</small></strong><p>аренды за период</p></div>
        <div><span><Icon name="clock" size={16} /> Удержания</span><strong>{data.metrics.pendingHours}<small> ч</small></strong><p>ожидают подтверждения</p></div>
        <div><span><Icon name="calendar" size={16} /> Свободно впереди</span><strong>{data.metrics.freeHours}<small> ч</small></strong><p>будущие открытые часы</p></div>
        <div><span><Icon name="wallet" size={16} /> Подтверждённая аренда</span><strong className="studio-value">{money(data.metrics.confirmedValue)}</strong><p>стоимость, оплата вне сервиса</p></div>
      </div>
      <div className="studio-occupancy"><div><strong>Загрузка аренды <span>{data.metrics.occupancy === null ? "—" : data.metrics.occupancy + "%"}</span></strong><p>Подтверждённые часы и удержания / часы работы без закрытых интервалов.</p></div><div className="studio-occupancy-track" aria-label={`Загрузка аренды: ${data.metrics.occupancy ?? "не определена"}${data.metrics.occupancy === null ? "" : "%"}`}><span style={{ width: `${data.metrics.occupancy || 0}%` }} /></div><small>{data.metrics.blockedHours} ч закрыто · {data.metrics.elapsedFreeHours} ч свободного времени уже прошло</small></div>
      <div className="studio-day-pills" aria-label="День расписания">{data.days.map((value) => {
        const occupied = data.locations.reduce((sum, loc) => sum + loc.schedule.find((item) => item.date === value).slots.filter((slot) => ["confirmed", "pending"].includes(slot.state)).length, 0);
        return <button key={value} aria-pressed={value === day} onClick={() => setActiveDate(value)}><span>{shortDate(value)}</span><strong>{occupied} ч аренды</strong></button>;
      })}</div>
      <div className="studio-calendar-heading"><h3>{dateLabel(day)}</h3><span>Время Астаны · 09:00–21:00</span></div>
      <div className="studio-legend">{Object.entries(stateLabels).map(([key, label]) => <span key={key}><i className={key} />{label}</span>)}</div>
      <p className="studio-scroll-hint">Прокрутите таблицу вправо. Нажмите съёмку, чтобы открыть заявку, или свободный час, чтобы подготовить закрытие времени.</p>
      <div className="studio-calendar-scroll" tabIndex={0} role="region" aria-label="Почасовая загрузка студии"><table className="studio-calendar"><caption className="sr-only">Загрузка площадок на {dateLabel(day)}</caption><thead><tr><th scope="col">Площадка</th>{Array.from({ length: 12 }, (_, i) => <th scope="col" key={i}>{String(i + 9).padStart(2, "0")}:00</th>)}</tr></thead><tbody>{data.locations.map((loc) => <tr key={loc.id}><th scope="row">{loc.name}</th>{loc.schedule.find((item) => item.date === day).slots.map((slot) => <td key={slot.time} className={slot.state}>
        {["confirmed", "pending", "free"].includes(slot.state) ? <button aria-label={`${loc.name}, ${slot.time}–${slot.end}, ${stateLabels[slot.state]}`} onClick={() => slot.state === "free" ? onBlockTime({ locationId: loc.id, date: day, startTime: slot.time, duration: 1, reason: "" }) : onBooking(slot.entityId)}><Icon name={slot.state === "free" ? "plus" : slot.state === "pending" ? "clock" : "check"} size={16} /><span>{slot.state === "free" ? "Открыто" : slot.state === "pending" ? "Ждёт" : "Бронь"}</span></button> : <span aria-label={`${loc.name}, ${slot.time}–${slot.end}, ${stateLabels[slot.state]}`}>{slot.state === "blocked" ? <Icon name="lock" size={16} /> : "—"}</span>}
      </td>)}</tr>)}</tbody></table></div>
      <section className="studio-upcoming"><div><h3>Ближайшие съёмки периода</h3><p>Выберите заявку, чтобы проверить контакты и принять решение.</p></div>{data.upcoming.length ? <div>{data.upcoming.map((booking) => <button key={booking.id} onClick={() => onBooking(booking.id)}><span className="studio-upcoming-date"><Icon name="calendar" size={17} />{shortDate(booking.date)}</span><span><strong>{data.locations.find((loc) => loc.id === booking.locationId)?.name}</strong><small>{booking.startTime} — {booking.endTime}</small></span><Status value={booking.status} /><Icon name="arrow" size={17} /></button>)}</div> : <p className="studio-empty">Предстоящих съёмок в этом периоде пока нет. Заявки с сайта появятся здесь после отправки.</p>}</section>
      <p className="studio-checked">Проверено {new Date(data.checkedAt).toLocaleTimeString("ru-RU", { timeZone: "Asia/Almaty", hour: "2-digit", minute: "2-digit", second: "2-digit" })} по Астане · автообновление раз в 30 секунд</p>
    </>}
  </div>;
}
