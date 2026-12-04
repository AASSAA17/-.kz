import React, { useEffect, useState, useRef } from "react";
import { api, money, astanaDate, dateLabel, navigate, locationImage } from "./lib";
import { Icon, Link, ErrorBox, Loading } from "./ui";
import PhotoViewer from "./PhotoViewer";
import { rememberVisit, rememberChoice, forgetChoice } from "./recent.mjs";
import { comparisonSettings, COMPARE_LIMIT } from "./comparison.mjs";
import AvailabilityCalendar from "./AvailabilityCalendar";
import { validateContact, displayPhone } from "./booking-flow.mjs";
import "./booking-flow.css";
import { briefSettings, briefQuery } from './brief-links.mjs';
import { catalogReturnPath } from './catalog-state.mjs';

export default function LocationDetail({ location, selected, toggleCompare, saved, toggleSaved }) {
  const params = new URLSearchParams(window.location.search);
  const linkedConditions = comparisonSettings(params, astanaDate(), astanaDate(90));
  const fromBrief = params.get('from') === 'brief';
  const originalBrief = briefSettings(params, astanaDate(), astanaDate(90), astanaDate(1));
  const linkedBrief = {
    ...(params.has("crew") ? { crew: linkedConditions.crew } : {}),
    ...(params.has("budget") ? { budget: linkedConditions.budget } : {}),
    ...(["portrait", "product", "lifestyle", "video"].includes(params.get("scene")) ? { scene: params.get("scene") } : {}),
  };
  const requestedDate = params.get("date") || "";
  const parsedDate = new Date(requestedDate + "T00:00:00Z");
  const dateFromLink = /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) &&
    requestedDate >= astanaDate() && requestedDate <= astanaDate(90) &&
    Number.isFinite(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === requestedDate;
  const initialDate = dateFromLink ? requestedDate : astanaDate(1);
  const [date, setDate] = useState(initialDate);
  const [duration, setDuration] = useState(/^[1-8]$/.test(params.get("duration") || "") ? Number(params.get("duration")) : 1);
  const [slots, setSlots] = useState([]);
  const [time, setTime] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [showUnavailable, setShowUnavailable] = useState(false);
  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState(''), [smsNotify, setSmsNotify] = useState(false), [notifyConfig, setNotifyConfig] = useState(null);
  useEffect(() => { let live=true; api('/notifications/config').then(value => { if(live)setNotifyConfig(value); }).catch(() => {}); return()=>{live=false;}; }, []);
  const [comment, setComment] = useState("");
  const [consent, setConsent] = useState(false);
  const [contactErrors, setContactErrors] = useState({});
  const [checking, setChecking] = useState(false);
  const [checkedAt, setCheckedAt] = useState(null);
  const [conflict, setConflict] = useState(null);
  const request = useRef({ signature: "", key: "" });
  const preferredTime = useRef(dateFromLink ? params.get("time") : null);
  const bookingPanel = useRef(null);
  const bookingForm = useRef(null);
  const stageTitle = useRef(null);
  const reviewController = useRef(null);
  const mutationLock = useRef(false);
  useEffect(() => () => reviewController.current?.abort(), []);
  useEffect(() => {
    const section = window.location.hash.slice(1);
    if (["booking", "space", "amenities"].includes(section)) document.getElementById(section)?.scrollIntoView({ block: "start" });
  }, [location.id]);
  const busy = submitting || checking;
  function goStep(value) {
    setStep(value);
    if (value !== 3) setConsent(false);
    requestAnimationFrame(() => {
      stageTitle.current?.focus({ preventScroll: true });
      stageTitle.current?.scrollIntoView({ block: "start" });
    });
  }
  function editContact(field, value) {
    ({ name: setName, phone: setPhone, email: setEmail, comment: setComment })[field](value);
    setContactErrors((previous) => ({ ...previous, [field]: undefined }));
    setConsent(false);
  }
  useEffect(() => { rememberVisit(location.id); }, [location.id]);
  useEffect(() => {
    if (time && !loading && !error) rememberChoice({ id: location.id, date, duration, time, ...linkedBrief });
  }, [location.id, date, duration, time, loading, error]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(Boolean(date));
    setTime("");
    setError("");
    if (!date) {
      setSlots([]);
      return;
    }
    api(
      `/locations/${location.id}/availability?date=${date}&duration=${duration}`,
      { signal: controller.signal },
    )
      .then((d) => {
        if (controller.signal.aborted) return;
        setSlots(d.slots);
        const preferred = preferredTime.current;
        preferredTime.current = null;
        if (d.slots.some((slot) => slot.time === preferred && slot.available))
          setTime(preferred);
        else if (preferred) {
          setConflict({ date, time: preferred });
          setSubmitError("Выбранное время больше недоступно. Выберите другой интервал.");
          forgetChoice(location.id, { date, duration, time: preferred });
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setError(e.message);
          setSlots([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [location.id, date, duration, refresh]);
  function chooseDate(value) {
    if (value === date) return;
    preferredTime.current = null;
    setTime("");
    setDate(value);
    setLoading(Boolean(value));
    setSubmitError("");
    setConflict(null);
    setConsent(false);
  }
  function chooseAlternative(slot) {
    preferredTime.current = slot.time;
    setTime(""); setDate(slot.date); setLoading(true); setConsent(false);
    setConflict(null); setSubmitError("");
    setRefresh((value) => value + 1);
    goStep(1);
  }
  async function review(e) {
    e.preventDefault();
    if (busy || mutationLock.current || !time) return;
    const contact = validateContact({ name, phone, comment, email });
    setContactErrors(contact.errors);
    if (!contact.valid) {
      const field = Object.keys(contact.errors)[0];
      bookingForm.current?.querySelector(`[name="${field}"]`)?.focus();
      return;
    }
    setChecking(true); setSubmitError("");
    const controller = new AbortController();
    reviewController.current = controller;
    try {
      const data = await api(`/locations/${location.id}/availability?${new URLSearchParams({ date, duration })}`, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (!data.slots.some((slot) => slot.time === time && slot.available)) {
        setConflict({ date, time });
        forgetChoice(location.id, { date, duration, time });
        setSubmitError("За время заполнения выбранный интервал стал недоступен. Контакты сохранены на этой странице, выберите другой вариант.");
        setRefresh((value) => value + 1);
        goStep(1);
        return;
      }
      setCheckedAt(new Date().toISOString());
      setName(contact.values.name); setPhone(displayPhone(contact.values.phone)); setComment(contact.values.comment);
      setConsent(false);
      goStep(3);
    } catch (error) {
      if (!controller.signal.aborted) setSubmitError(error.message);
    } finally {
      if (!controller.signal.aborted) setChecking(false);
    }
  }
  async function submit(e) {
    e.preventDefault();
    if (step !== 3 || busy || mutationLock.current || !time || !consent) return;
    const contact = validateContact({ name, phone, comment, email });
    if (!contact.valid) { setContactErrors(contact.errors); goStep(2); return; }
    mutationLock.current = true;
    setSubmitting(true);
    setSubmitError("");
    const body = {
      locationId: location.id,
      date,
      startTime: time,
      duration,
      expectedTotal: location.price * duration,
      ...contact.values,
      consent,
      smsNotify,
    };
    const signature = JSON.stringify(body);
    if (request.current.signature !== signature)
      request.current = { signature, key: crypto.randomUUID() };
    try {
      const d = await api("/bookings", {
        method: "POST",
        headers: { "Idempotency-Key": request.current.key },
        body: signature,
      });
      forgetChoice(location.id);
      navigate(`/booking/${d.booking.publicToken}`);
    } catch (e) {
      setSubmitError(e.message);
      if (e.status === 409) {
        setConflict({ date, time });
        forgetChoice(location.id);
        goStep(1);
        setRefresh((v) => v + 1);
        if (e.code === 'PRICE_CHANGED') setSubmitError(e.message + ' Перезагрузите страницу, чтобы увидеть новый тариф.');
      }
    } finally {
      mutationLock.current = false;
      setSubmitting(false);
    }
  }
  const end = time
    ? `${String(Number(time.slice(0, 2)) + duration).padStart(2, "0")}:00`
    : "";
  return (
    <div className="detail section">
      <Link to={fromBrief ? "/brief?" + briefQuery({ ...originalBrief, date, duration, time: time || originalBrief.time }) : catalogReturnPath(params.get('catalog'),astanaDate(),astanaDate(90))} className="back-link">
        <Icon name="left" size={16} />{fromBrief ? 'Вернуться к брифу' : 'Вернуться к подборке'}
      </Link>
      <div className="detail-heading">
        <div>
          <h1>{location.name}</h1>
          <p className="location-kind">{location.type}, Астана</p>
          <p>
            <Icon name="pin" size={17} />
            {location.address || "Астана, образец карточки"}
          </p>
          <button className="button detail-compare" aria-pressed={selected.includes(location.id)} disabled={!selected.includes(location.id) && selected.length >= COMPARE_LIMIT} onClick={() => toggleCompare(location.id)}>
            <Icon name={selected.includes(location.id) ? "check" : "compare"} size={17} />{selected.includes(location.id) ? "Площадка в сравнении" : selected.length >= COMPARE_LIMIT ? "В сравнении уже 3 площадки" : "Добавить к сравнению"}
          </button>
        </div>
      </div>
      <button type="button" className="button detail-save-action" aria-pressed={saved} onClick={toggleSaved}><Icon name="heart" size={20}/>{saved ? "В моей подборке" : "Сохранить площадку"}</button>
      <nav className="detail-section-nav" aria-label="О площадке"><a href="#space">Пространство</a><a href="#amenities">Удобства</a><a href="#booking">Дата и время <Icon name="arrow" size={14} /></a>{selected.includes(location.id) && <Link to="/compare"><Icon name="compare" size={14} /> Открыть сравнение</Link>}</nav>
      <div className="detail-grid">
        <div id="space">
          <PhotoViewer src={locationImage(location)} name={location.name} demo={location.demo !== false} />
          {location.demo === false && location.gallery?.length > 1 && <div className="location-gallery">{location.gallery.slice(1).map(photo => <a href={photo} key={photo} target="_blank" rel="noopener noreferrer"><img src={photo} alt={`${location.name}, дополнительный ракурс`} loading="lazy" /></a>)}</div>}
          <div className="detail-specs">
            <span>
              <Icon name="grid" />
              {location.area} м²
            </span>
            <span>
              <Icon name="users" />
              До {location.capacity} человек
            </span>
            <span>
              <Icon name="clock" />
              {location.demo ? '09:00-21:00' : 'По расписанию владельца'}
            </span>
          </div>
          <h2 className="small-heading">Характер пространства</h2>
          <p className="detail-description">{location.description}</p>
          {location.demo === false && <><h3>Входит в аренду</h3><p>{location.included?.join(', ') || 'Владелец не указал комплектацию'}</p><p><strong>Тишина для записи:</strong> {location.quiet === 'confirmed' ? 'Подтверждена владельцем' : location.quiet === 'no' ? 'Владелец предупредил о шуме' : 'Не подтверждена владельцем'}</p>{location.video && <a className="text-link" href={location.video} target="_blank" rel="noopener noreferrer">Видео от входа до зоны съёмки </a>}</>}
          <h3 id="amenities">Всё для вашего кадра</h3>
          <div className="amenities">
            {location.amenities?.map((a) => (
              <span key={a}>
                <Icon name="check" size={17} />
                {a}
              </span>
            ))}
          </div>
          <div className="rules">
            <h3>Перед съёмкой</h3>
            <p>
              Аренда от одного часа. Время указано по Астане (UTC+5). Заявка
              временно удерживает выбранный интервал на 2 рабочих часа студии.
              Бронирование действует после подтверждения владельца или администратора.
            </p>
            <p>
              {location.demo ? 'Образец карточки для знакомства с сервисом. Реальная аренда по этой карточке недоступна.' : 'Карточка предоставлена владельцем. Оплата внутри платформы пока не подключена.'}
            </p>
            {location.demo === false && <p className="location-rules">{location.rules}</p>}
            <Link className="text-link" to={"/planner?" + new URLSearchParams({ date, duration, locations: location.id })}>
              Посмотреть свободное время на неделю <Icon name="arrow" size={16} />
            </Link>
          </div>
          <div className="detail-day-callout"><Icon name="checklist" size={29} /><div><h3>Чтобы всё успеть на площадке.</h3><p>Составьте тайминг, соберите шот-лист и проверьте подготовку в «Режиссёрской».</p><Link to={"/director?" + new URLSearchParams({ date, duration, location: location.id, ...(time ? { time } : {}), ...linkedBrief })} className="text-link">Подготовить съёмочный день <Icon name="arrow" size={16} /></Link></div></div>
        </div>
        <aside className="booking-panel" id="booking" ref={bookingPanel} tabIndex={-1}>
          <div className="booking-price">
            <b>{money(location.price)}</b>
            <span>/ час</span>
          </div>
          <div className="booking-trust"><span><Icon name="clock" size={14} /> От 1 часа</span><span><Icon name="check" size={14} /> Без оплаты на сайте</span></div>
          <div className="booking-progress">
            <button
              className={step === 1 ? "current" : ""}
              aria-current={step === 1 ? "step" : undefined}
              disabled={busy}
              onClick={() => goStep(1)}
            >
              1. Время
            </button>
            <span />
            <button
              className={step === 2 ? "current" : ""}
              aria-current={step === 2 ? "step" : undefined}
              disabled={!time || busy}
              onClick={() => goStep(2)}
            >
              2. Контакты
            </button>
            <span />
            <button className={step === 3 ? "current" : ""} aria-current={step === 3 ? "step" : undefined} disabled={step !== 3 || busy}>3. Проверка</button>
          </div>
          <form ref={bookingForm} noValidate onSubmit={step === 2 ? review : submit} key={step} className="booking-step">
            {step === 1 ? (
              <>
                <h3 ref={stageTitle} tabIndex={-1}>Когда будем снимать?</h3>
                <div className="quick-dates" aria-label="Быстрый выбор даты">
                  {["Сегодня", "Завтра", "Послезавтра"].map((label, offset) => (
                    <button key={label} type="button" aria-pressed={date === astanaDate(offset)} onClick={() => chooseDate(astanaDate(offset))}>{label}</button>
                  ))}
                </div>
                <div className="form-row">
                  <label>
                    Дата
                    <input
                      required
                      type="date"
                      min={astanaDate()}
                      max={astanaDate(90)}
                      value={date}
                      onChange={(e) => chooseDate(e.target.value)}
                    />
                  </label>
                  <label>
                    Длительность
                    <select
                      value={duration}
                      onChange={(e) => {
                        preferredTime.current = null;
                        setTime("");
                        setLoading(Boolean(date));
                        setDuration(Number(e.target.value));
                        setSubmitError("");
                        setConflict(null);
                        setConsent(false);
                      }}
                    >
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                        <option key={n} value={n}>
                          {n} ч.
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <AvailabilityCalendar locationId={location.id} date={date} duration={duration} revision={refresh} target={conflict || { date, time: "12:00" }} showAlternatives={!!conflict || (!loading && !error && !!date && !slots.some((slot) => slot.available))} onDate={chooseDate} onAlternative={chooseAlternative} />
                <div className="field-label">
                  Начало съёмки <span>UTC+5</span>
                </div>
                {!loading && !error && <div className="slot-toolbar"><span>{slots.filter((slot) => slot.available).length} свободных вариантов</span><label><input type="checkbox" checked={showUnavailable} onChange={(e) => setShowUnavailable(e.target.checked)} /> Показать занятые</label></div>}
                {loading ? (
                  <Loading text="Проверяем свободное время…" />
                ) : (
                  <div className="slots">
                    {slots.filter((slot) => showUnavailable || slot.available).map((s) => (
                      <button
                        type="button"
                        key={s.time}
                        disabled={!s.available}
                        aria-pressed={time === s.time}
                        className={time === s.time ? "chosen" : ""}
                        onClick={() => {
                          setTime(s.time);
                          setSubmitError("");
                          setConflict(null);
                          setConsent(false);
                        }}
                      >
                        {s.time}
                      </button>
                    ))}
                  </div>
                )}
                {!loading && date && !slots.some((s) => s.available) && !error && (
                  <p className="muted">
                    На эту дату нет свободных интервалов. Выберите другой день.
                  </p>
                )}
                <ErrorBox>{submitError || error}</ErrorBox>
                {error && (
                  <button
                    className="text-link"
                    type="button"
                    onClick={() => setRefresh((v) => v + 1)}
                  >
                    Обновить расписание
                  </button>
                )}
                <div className="booking-total">
                  <span>
                    {duration} ч. × {money(location.price)}
                  </span>
                  <b>{money(location.price * duration)}</b>
                </div>
                {time && <div className="booking-selected-time" role="status"><Icon name="calendar" size={18} /><span>{dateLabel(date)}<b>{time} - {end} · {duration} ч</b></span><Icon name="check" size={18} /></div>}
                <button
                  type="button"
                  className="button primary full"
                  disabled={!time || loading}
                  onClick={() => goStep(2)}
                >
                  Продолжить <Icon name="arrow" />
                </button>
                <p className="panel-note">
                  Без оплаты на сайте. После заявки студия подтвердит время.
                </p>
              </>
            ) : step === 2 ? (
              <>
                <h3 ref={stageTitle} tabIndex={-1}>Оставьте контакты</h3>
                <p className="booking-step-intro">На следующем шаге проверим детали. Заявка пока не отправляется.</p>
                <div className="booking-summary">
                  {dateLabel(date)}
                  <br />
                  <b>
                    {time} - {end} · {duration} ч.
                  </b>
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => goStep(1)}
                    disabled={busy}
                  >
                    Изменить время
                  </button>
                </div>
                <label>
                  Ваше имя
                  <input
                    name="name"
                    autoComplete="name"
                    required
                    minLength={2}
                    maxLength={80}
                    value={name}
                    onChange={(e) => editContact("name", e.target.value)}
                    disabled={busy}
                    aria-invalid={!!contactErrors.name}
                    aria-describedby={contactErrors.name ? "booking-name-error" : undefined}
                    placeholder="Как к вам обращаться"
                  />
                  {contactErrors.name && <small className="booking-field-error" id="booking-name-error">{contactErrors.name}</small>}
                </label>
                <label>
                  Телефон
                  <input
                    name="phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    required
                    value={phone}
                    onChange={(e) => editContact("phone", e.target.value)}
                    disabled={busy}
                    onBlur={() => { if (validateContact({ name, phone, comment }).errors.phone === undefined) setPhone(displayPhone(phone)); }}
                    aria-invalid={!!contactErrors.phone}
                    aria-describedby={contactErrors.phone ? "booking-phone-error" : "booking-phone-hint"}
                    placeholder="+7 700 123 45 67"
                    maxLength={25}
                  />
                  {contactErrors.phone ? <small className="booking-field-error" id="booking-phone-error">{contactErrors.phone}</small> : <small className="booking-field-hint" id="booking-phone-hint">Для связи с владельцем площадки.</small>}
                </label>
                <label>Email для уведомлений (необязательно)<input name="email" type="email" autoComplete="email" maxLength={254} value={email} disabled={busy || !notifyConfig?.email || location.demo !== false} onChange={e=>editContact('email',e.target.value)} aria-invalid={!!contactErrors.email} />{contactErrors.email && <small className="booking-field-error">{contactErrors.email}</small>}<small className="booking-field-hint">{location.demo !== false ? 'У образца карточки нет владельца: уведомления не отправляются.' : notifyConfig?.email ? 'Получите письмо о получении заявки и её статусе.' : 'Письма пока недоступны. Статус останется в личной комнате заявки.'}</small></label>
                <label className="check"><input type="checkbox" checked={smsNotify} disabled={busy || !notifyConfig?.sms || location.demo !== false} onChange={e=>{setSmsNotify(e.target.checked);setConsent(false);}} />Получить SMS после подтверждения брони владельцем</label>{!notifyConfig?.sms && <p className="booking-field-hint">SMS пока не подключены. Отправка заявки работает без них.</p>}
                <label>
                  Комментарий <span className="muted">необязательно</span>
                  <textarea
                    name="comment"
                    value={comment}
                    onChange={(e) => editContact("comment", e.target.value)}
                    disabled={busy}
                    aria-invalid={!!contactErrors.comment}
                    aria-describedby={contactErrors.comment ? "booking-comment-error" : undefined}
                    maxLength={1000}
                    placeholder="Что планируете снимать?"
                    rows={3}
                  />
                  {contactErrors.comment && <small className="booking-field-error" id="booking-comment-error">{contactErrors.comment}</small>}
                </label>
                <ErrorBox>{submitError || error}</ErrorBox>
                <button className="button primary full" disabled={busy}>{checking ? "Проверяем время…" : "Проверить заявку"}<Icon name="arrow" /></button>
                <p className="panel-note"><Icon name="lock" size={12} /> Контакты остаются на этой странице до отправки. Они не записываются в хранилище браузера.</p>
              </>
            ) : (
              <>
                <h3 ref={stageTitle} tabIndex={-1}>Всё верно? Отправим.</h3>
                <p className="booking-step-intro">Проверьте площадку, время и контакты. Оплата на сайте не требуется.</p>
                <div className="booking-final-card"><div><Icon name="camera" size={18} /><strong>{location.name}</strong></div><dl><div><dt>Дата</dt><dd>{dateLabel(date)}</dd></div><div><dt>Время Астаны</dt><dd>{time} - {end} · {duration} ч</dd></div><div><dt>Имя</dt><dd>{name}</dd></div><div><dt>Телефон</dt><dd>{displayPhone(phone)}</dd></div>{email && <div><dt>Email</dt><dd>{email}</dd></div>}{smsNotify && <div><dt>Уведомление</dt><dd>SMS после подтверждения владельцем</dd></div>}</dl>{comment && <p className="booking-review-comment"><span>Комментарий</span>{comment}</p>}<div className="booking-review-edit"><button className="text-link" type="button" disabled={busy} onClick={() => goStep(1)}>Изменить время</button><button className="text-link" type="button" disabled={busy} onClick={() => goStep(2)}>Изменить контакты</button></div></div>
                {checkedAt && <p className="booking-preflight-note"><Icon name="check" size={14} />Время проверено в {new Date(checkedAt).toLocaleTimeString("ru-RU", { timeZone: "Asia/Almaty", hour: "2-digit", minute: "2-digit" })} по Астане. До отправки интервал не удерживается.</p>}
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    required
                    checked={consent}
                    disabled={busy}
                    onChange={(e) => setConsent(e.target.checked)}
                  />
                  <span>
                    Согласен на обработку имени и телефона для оформления этой
                    заявки.
                  </span>
                </label>
                <ErrorBox>{submitError || error}</ErrorBox>
                <div className="booking-total">
                  <span>Итого за аренду</span>
                  <b>{money(location.price * duration)}</b>
                </div>
                <button
                  className="button primary full"
                  disabled={busy || !consent}
                >
                  {submitting ? "Отправляем…" : "Отправить заявку"}
                  <Icon name="arrow" />
                </button>
                <p className="panel-note">
                  Заявка ещё не означает подтверждённую бронь.
                </p>
              </>
            )}
          </form>
        </aside>
      </div>
      <div className="mobile-booking-bar"><div><strong>{money(location.price * duration)}</strong><span>{duration} ч · {time ? `${time} - ${end}` : "Выберите начало съёмки"}</span></div><button className="button primary" disabled={busy || (step === 3 && !consent)} onClick={() => {
        if (step === 1 && time && !loading && !error) goStep(2);
        else if (step > 1) bookingForm.current?.requestSubmit();
        bookingPanel.current?.focus({ preventScroll: true });
        bookingPanel.current?.scrollIntoView({ block: "start" });
      }}>{submitting ? "Отправляем…" : checking ? "Проверяем…" : step === 3 ? "Отправить" : step === 2 ? "Проверить" : time && !loading ? "К контактам" : "Выбрать время"}<Icon name="arrow" size={16} /></button></div>
    </div>
  );
}

