import React, { useEffect, useRef, useState } from "react";
import { api, astanaDate, dateLabel, locationImage, money } from "./lib";
import { ErrorBox, Icon, Link, Loading, Status } from "./ui";
import { PREPARATION_KEY, preparationItems, readPreparation, writePreparation, teamCard, downloadTeamCard } from "./booking-room.mjs";
import "./booking-room.css";
import { PaymentTerms } from "./PaymentTerms";
import BookingConversation from "./BookingConversation";
import NotificationPanel from './NotificationPanel';

const messages = {
  pending: { title: "Идея уже в работе.", text: "Заявка у студии. Здесь появится решение по выбранному времени; страница обновляется автоматически.", next: "Дождитесь подтверждения студии. До него время удерживается временно, а съёмка ещё не согласована." },
  confirmed: { title: "Всё начинается с кадра.", text: "Студия подтвердила выбранное время. Можно собирать команду и готовиться к съёмке.", next: "Уточните со студией адрес, вход, оборудование и условия оплаты. Платежи на сайте не принимаются." },
  expired: { title: "Найдём другое время.", text: "Срок ожидания подтверждения истёк. Эта заявка больше не удерживает площадку.", next: "Откройте расписание и проверьте свободное время заново. Можно выбрать эту же площадку или другую." },
  rejected: { title: "У истории есть продолжение.", text: "Студия отклонила заявку. Выбранный интервал больше не удерживается.", next: "Проверьте другие часы или подберите пространство под вашу идею." },
  cancelled: { title: "Планы могут меняться.", text: "Заявка отменена и больше не удерживает время на площадке.", next: "Когда будете готовы, откройте расписание и выберите новый интервал." },
};
const shortTime = (value) => new Date(value).toLocaleTimeString("ru-RU", { timeZone: "Asia/Almaty", hour: "2-digit", minute: "2-digit", second: "2-digit" });
const deadline = (value) => new Date(value).toLocaleString("ru-RU", { timeZone: "Asia/Almaty", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

function PreparationChecklist({ booking }) {
  const [checks, setChecks] = useState(() => {
    try { return readPreparation(localStorage.getItem(PREPARATION_KEY), booking.id); }
    catch { return []; }
  });
  const [saved, setSaved] = useState(true);
  function toggle(id) {
    const next = checks.includes(id) ? checks.filter((item) => item !== id) : [...checks, id];
    setChecks(next);
    try {
      localStorage.setItem(PREPARATION_KEY, writePreparation(localStorage.getItem(PREPARATION_KEY), booking.id, next));
      setSaved(true);
    } catch { setSaved(false); }
  }
  return <section className="shoot-preparation" aria-labelledby="preparation-title">
    <div className="shoot-section-title"><div><h2 id="preparation-title">Подготовка к съёмке</h2></div><span className="shoot-progress-count" role="status">{checks.length}/{preparationItems.length}</span></div>
    <div className="shoot-prep-track" aria-label={`Готово ${checks.length} из ${preparationItems.length}`}><span style={{ transform: `scaleX(${checks.length / preparationItems.length})` }} /></div>
    <div className="shoot-prep-list">{preparationItems.map((item) => <label key={item.id} className={checks.includes(item.id) ? "complete" : ""}><input type="checkbox" checked={checks.includes(item.id)} onChange={() => toggle(item.id)} /><span><strong>{item.label}</strong><small>{item.detail}</small></span></label>)}</div>
    <p className="shoot-local-note"><Icon name="lock" size={13} />{saved ? "Отметки сохраняются только в этом браузере. Команда их не видит." : "Отметки доступны до закрытия страницы: браузер не разрешил сохранение."}</p>
  </section>;
}

export default function BookingRoom({ token, locations }) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [withdraw, setWithdraw] = useState(false);
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState("");
  const request = useRef({ sequence: 0, controller: null, mutating: false, alive: true });
  const confirmButton = useRef(null);
  const withdrawButton = useRef(null);
  async function refresh(quiet = false) {
    if (request.current.mutating) return;
    const sequence = ++request.current.sequence;
    request.current.controller?.abort();
    const controller = new AbortController();
    request.current.controller = controller;
    if (!quiet) setBusy(true);
    try {
      const data = await api(`/bookings/${encodeURIComponent(token)}`, { signal: controller.signal });
      if (request.current.alive && sequence === request.current.sequence) {
        setResult({ booking: data.booking, checkedAt: new Date().toISOString() });
        setError("");
      }
    } catch (e) {
      if (request.current.alive && !controller.signal.aborted && sequence === request.current.sequence) setError(e.message);
    } finally {
      if (request.current.alive && sequence === request.current.sequence) setBusy(false);
    }
  }
  useEffect(() => {
    request.current.alive = true;
    refresh();
    const timer = setInterval(() => refresh(true), 30000);
    return () => {
      clearInterval(timer);
      request.current.alive = false;
      request.current.sequence++;
      request.current.controller?.abort();
    };
  }, [token]);
  useEffect(() => { if (withdraw) confirmButton.current?.focus(); }, [withdraw]);
  function closeWithdraw() {
    setWithdraw(false);
    requestAnimationFrame(() => withdrawButton.current?.focus());
  }
  async function cancelPending() {
    if (request.current.mutating) return;
    request.current.mutating = true;
    request.current.sequence++;
    request.current.controller?.abort();
    setBusy(true); setError(""); setNotice("");
    try {
      const data = await api(`/bookings/${encodeURIComponent(token)}/cancel`, { method: "POST", body: JSON.stringify({ confirm: true }) });
      if (request.current.alive) {
        setResult({ booking: data.booking, checkedAt: new Date().toISOString() });
        setWithdraw(false);
        setNotice("Заявка отозвана. Время снова доступно для других заявок.");
      }
    } catch (e) {
      if (request.current.alive) {
        request.current.mutating = false;
        if (e.status === 409) await refresh(true);
        setError(e.message);
      }
    } finally {
      request.current.mutating = false;
      if (request.current.alive) setBusy(false);
    }
  }
  async function copy(value, kind) {
    try { await navigator.clipboard.writeText(value); setCopied(kind); }
    catch { setNotice(kind === "private" ? "Скопируйте личную ссылку из адресной строки." : "Не удалось скопировать текст. Скачайте карточку для команды."); }
  }
  const booking = result?.booking;
  const loc = locations.find((item) => item.id === booking?.locationId);
  const message = messages[booking?.status];
  const active = booking && ["pending", "confirmed"].includes(booking.status);
  const planDate = booking?.date >= astanaDate() && booking?.date <= astanaDate(90) ? booking.date : astanaDate(1);
  const planQuery = booking ? new URLSearchParams({ date: planDate, duration: String(booking.duration), locations: booking.locationId }).toString() : "";
  const directorQuery = booking ? new URLSearchParams({ date: planDate, duration: String(booking.duration), time: booking.startTime, location: booking.locationId }).toString() : "";
  return <section className="booking-room section">
    <div className="shoot-topline"><Link to="/#locations" className="back-link"><Icon name="left" size={16} /> К локациям</Link><span><Icon name="lock" size={14} /> Личное пространство съёмки</span></div>
    {!booking ? <div className="shoot-loading"><h1>{error ? "Не удалось открыть заявку" : "Собираем детали съёмки…"}</h1><ErrorBox>{error}</ErrorBox>{!error && <Loading />}<button className="button" disabled={busy} onClick={() => refresh()}>{busy ? "Проверяем…" : "Попробовать ещё раз"}</button></div> : <>
      <div className={`shoot-hero ${booking.status}`}>
        <div className="shoot-hero-content"><Status value={booking.status} /><h1>{message?.title || "Всё о вашей съёмке."}</h1><p>{message?.text}</p><div className="shoot-live"><i className={error ? "offline" : ""} /><span>{error ? "Не удалось проверить актуальность" : `Проверено ${shortTime(result.checkedAt)} по Астане`}</span><button disabled={busy} onClick={() => refresh()} aria-label="Обновить статус"><Icon name="refresh" size={14} />{busy ? "Проверяем…" : "Обновить"}</button></div></div>
        <div className="shoot-hero-photo">{loc && <img src={locationImage(loc)} alt={loc.name} />}<div><span>{loc?.type || "Съёмочная площадка"}</span><strong>{booking.locationName}</strong><small>{loc?.address || "Астана, образец карточки"}</small></div></div>
      </div>
      <ErrorBox>{error}</ErrorBox>{notice && <p className="notice shoot-notice" role="status">{notice}</p>}
      <ol className="shoot-stages" aria-label="Этапы заявки"><li className="done"><span><Icon name="check" size={17} /></span><div><strong>Заявка отправлена</strong><small>{deadline(booking.createdAt)} · Астана</small></div></li><li className={booking.status === "confirmed" ? "done" : booking.status === "pending" ? "current" : "closed"}><span><Icon name={booking.status === "confirmed" ? "check" : "clock"} size={17} /></span><div><strong>{booking.status === "pending" ? "Студия проверяет" : booking.status === "confirmed" ? "Время подтверждено" : "Заявка закрыта"}</strong><small>{booking.status === "pending" ? "Ожидаем решение по времени" : booking.status === "confirmed" ? "Можно готовить съёмку" : "Время больше не удерживается"}</small></div></li><li className={booking.status === "confirmed" ? "current" : ""}><span><Icon name="camera" size={17} /></span><div><strong>{booking.status === "confirmed" ? "Подготовка к съёмке" : "Следующий шаг"}</strong><small>{booking.status === "confirmed" ? "Тайминг, техника и команда" : active ? "После подтверждения студии" : "Выберите новый интервал"}</small></div></li></ol>
      <div className="shoot-workspace"><div className="shoot-main">
        <section className="shoot-next"><h2>{active ? "От плана, к съёмке." : "Продолжим вашу историю."}</h2><p>{message?.next}</p>{booking.status === "pending" && booking.expiresAt && <div className="shoot-deadline"><Icon name="clock" size={20} /><div><strong>Удержание до {deadline(booking.expiresAt)}</strong><small>По Астане. Срок считается в рабочих часах студии: 09:00-21:00. После истечения доступность проверяется заново.</small></div></div>}
          {active ? <Link className="text-link" to={`/director?${directorQuery}`}>Собрать тайминг в режиссёрской <Icon name="arrow" size={16} /></Link> : <div className="shoot-next-actions"><Link className="button primary" to={`/planner?${planQuery}`}>Выбрать новое время <Icon name="arrow" size={16} /></Link><Link className="text-link" to="/discover">Подобрать другую площадку</Link></div>}
        </section>
        <PaymentTerms token={token} status={booking.status} />
        <NotificationPanel token={token}/>
        <section className="shoot-preparation"><h2>На связи с площадкой</h2><p>Уточните детали съёмки в личной переписке и посмотрите, как менялся статус заявки.</p><BookingConversation token={token} title={`${booking.locationName}, ${dateLabel(booking.date)}, ${booking.startTime}–${booking.endTime}`} /></section>
        {active && <PreparationChecklist key={booking.id} booking={booking} />}
        {active && <section className="shoot-team"><div className="shoot-team-icon"><Icon name="users" size={27} /></div><div><h2>Одна карточка. Все детали.</h2><p>Площадка, дата, время и статус на момент скачивания. Можно отправить команде, открыть без интернета или распечатать.</p><div className="shoot-team-actions"><button className="button" disabled={busy || !!error} onClick={() => downloadTeamCard(booking, result.checkedAt)}><Icon name="download" size={16} /> Скачать карточку</button><button className="text-link" disabled={busy || !!error} onClick={() => copy(teamCard(booking, result.checkedAt).text, "team")}>{copied === "team" ? "Текст скопирован" : "Скопировать детали"}<Icon name="share" size={16} /></button></div><small>Файл HTML без телефона, имени клиента и личной ссылки. Для печати откройте файл и нажмите Ctrl+P.</small></div></section>}
      </div><aside className="shoot-summary" aria-labelledby="shoot-details-title"><div className="shoot-summary-inner"><h2 id="shoot-details-title">{booking.locationName}</h2><dl><div><dt><Icon name="calendar" size={17} /> Дата</dt><dd>{dateLabel(booking.date)}</dd></div><div><dt><Icon name="clock" size={17} /> Время Астаны, UTC+5</dt><dd>{booking.startTime} - {booking.endTime}<small>{booking.duration} ч аренды</small></dd></div><div className="shoot-total"><dt>Стоимость аренды</dt><dd>{money(booking.totalPrice)}</dd></div></dl><p className="shoot-payment-note">Оплата вне сервиса. Условия согласуются со студией.</p>
        {booking.status === "confirmed" && <a className="button primary full" href={`/api/bookings/${encodeURIComponent(token)}/calendar.ics`}><Icon name="calendar" size={17} /> Добавить в календарь</a>}
        <button className="button full" onClick={() => copy(window.location.href, "private")}><Icon name="lock" size={15} />{copied === "private" ? "Личная ссылка скопирована" : "Сохранить личную ссылку"}</button><p className="shoot-private-note">По этой ссылке виден статус; ожидающую заявку можно отозвать. Сохраните её для себя. Команде отправляйте карточку съёмки.</p><small className="shoot-booking-id">Заявка № {booking.id}</small>
        {booking.status === "pending" && <div className="shoot-withdraw">{!withdraw ? <button ref={withdrawButton} className="text-link" disabled={busy} onClick={() => setWithdraw(true)}>Планы изменились? Отозвать заявку</button> : <div role="group" aria-labelledby="withdraw-title" onKeyDown={(e) => { if (e.key === "Escape" && !busy) closeWithdraw(); }}><h3 id="withdraw-title">Отозвать ожидающую заявку?</h3><p>Интервал освободится. Чтобы вернуться к нему позже, понадобится новая заявка и повторная проверка времени.</p><button ref={confirmButton} className="button full" disabled={busy} onClick={closeWithdraw}>Оставить заявку</button><button className="shoot-withdraw-confirm" disabled={busy} onClick={cancelPending}>{busy ? "Отзываем…" : "Да, отозвать заявку"}</button></div>}</div>}
        {booking.status === "confirmed" && <p className="shoot-change-note">Чтобы перенести или отменить подтверждённую съёмку, обратитесь к администратору студии.</p>}
      </div></aside></div>
      <p className="shoot-footer-note">Статус обновляется раз в 30 секунд · время Астаны</p>
    </>}
  </section>;
}
