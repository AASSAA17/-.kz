import React, { useEffect, useRef, useState } from "react";
import { shootScenes } from "../shared/discovery.mjs";
import { comparisonSettings, COMPARE_LIMIT } from "./comparison.mjs";
import { api, astanaDate, dateLabel, locationImage, money } from "./lib";
import { ErrorBox, Icon, Link, Loading } from "./ui";

function initialCriteria(locations) {
  const params = new URLSearchParams(window.location.search);
  const values = comparisonSettings(params, astanaDate(), astanaDate(90));
  const known = new Set(locations.flatMap((loc) => loc.amenities));
  return {
    ...values,
    date: values.date || astanaDate(1),
    budget: String(values.budget || ""),
    scene: shootScenes.some((item) => item.id === params.get("scene")) ? params.get("scene") : "portrait",
    amenities: [...new Set(params.getAll("amenity"))].filter((name) => known.has(name)),
  };
}

function initialStep() {
  const view = new URLSearchParams(window.location.search).get("view");
  return view === "results" ? 3 : view === "conditions" ? 2 : 1;
}

export default function Discovery(props) {
  if (props.error) return <div className="section"><ErrorBox>{props.error}</ErrorBox><button className="button" onClick={props.retry}>Загрузить каталог</button></div>;
  if (!props.locations.length) return <Loading text="Готовим персональную подборку…" />;
  return <Finder {...props} />;
}

function Finder({ locations, selected, toggleCompare }) {
  const [criteria, setCriteria] = useState(() => initialCriteria(locations));
  const [step, setStep] = useState(initialStep);
  const [response, setResponse] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [share, setShare] = useState("");
  const heading = useRef(null);
  const scene = shootScenes.find((item) => item.id === criteria.scene);
  const amenities = [...new Set(locations.flatMap((loc) => loc.amenities))];
  const query = new URLSearchParams({ scene: criteria.scene, date: criteria.date, duration: criteria.duration, crew: criteria.crew, budget: criteria.budget || 0 });
  criteria.amenities.forEach((name) => query.append("amenity", name));
  const queryString = query.toString();
  const current = response?.query === queryString && response.refresh === refresh ? response : null;
  const data = current?.data;
  const path = `/discover?${queryString}${step === 3 ? "&view=results" : step === 2 ? "&view=conditions" : ""}`;
  const validBudget = criteria.budget === "" || /^\d+$/.test(criteria.budget) && Number(criteria.budget) <= 9999999;
  const validDate = Boolean(comparisonSettings(new URLSearchParams({ date: criteria.date }), astanaDate(), astanaDate(90)).date);
  const valid = validBudget && validDate;
  const update = (key, value) => setCriteria((previous) => ({ ...previous, [key]: value }));

  useEffect(() => {
    window.history.replaceState(window.history.state, "", path);
  }, [path]);
  useEffect(() => {
    const restore = () => { setCriteria(initialCriteria(locations)); setStep(initialStep()); };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [locations]);
  useEffect(() => {
    if (step !== 3 || !valid) return;
    const controller = new AbortController();
    api(`/locations/match?${queryString}`, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setResponse({ query: queryString, refresh, data }); })
      .catch((error) => { if (!controller.signal.aborted) setResponse({ query: queryString, refresh, error: error.message }); });
    return () => controller.abort();
  }, [step, queryString, refresh, valid]);

  function go(next) {
    setStep(next);
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "start" });
  }
  function detailPath(id, time) {
    const params = new URLSearchParams({ date: criteria.date, duration: criteria.duration, crew: criteria.crew, budget: criteria.budget || 0, scene: criteria.scene });
    if (time) params.set("time", time);
    return `/locations/${id}?${params}`;
  }

  return <div className="finder section">
    <header className="finder-heading">
      <div><Link to="/#locations" className="back-link">← Каталог локаций</Link><div className="eyebrow">Ваша идея → подходящее место</div><h1>Сначала замысел.<br /><em>Потом — пространство.</em></h1><p>Расскажите о съёмке. Мы сопоставим условия, объясним выбор и проверим свободные часы.</p></div>
      <div className="finder-contact-sheet" aria-hidden="true"><img src="/images/loft.jpg" alt="" /><img src="/images/garden.jpg" alt="" /><img src="/images/cyclorama.jpg" alt="" /><span>Найдите свой ракурс.</span></div>
    </header>
    <nav className="finder-steps" ref={heading} tabIndex={-1} aria-label="Шаги подбора">{["Идея", "Условия", "Ваша подборка"].map((title, index) => <button key={title} onClick={() => go(index + 1)} disabled={index === 2 && !valid} aria-current={step === index + 1 ? "step" : undefined}><span>{index + 1 < step ? <Icon name="check" size={14} /> : `0${index + 1}`}</span>{title}</button>)}</nav>

    {step === 1 && <section className="finder-stage" aria-labelledby="scene-title">
      <div className="finder-stage-title"><div><span className="eyebrow">01 / Идея</span><h2 id="scene-title">Что будет в кадре?</h2></div><p>Формат определит предпочтения.<br />Обязательные условия зададим дальше.</p></div>
      <div className="finder-scenes">{shootScenes.map((item) => <button type="button" key={item.id} aria-pressed={criteria.scene === item.id} onClick={() => update("scene", item.id)}>
        <div><img src={`/images/${item.image}.jpg`} alt="" /><span className="scene-radio">{criteria.scene === item.id && <Icon name="check" size={16} />}</span></div><span className="scene-copy"><Icon name={item.icon} size={20} /><strong>{item.title}</strong><small>{item.description}</small></span>
      </button>)}</div>
      <div className="finder-stage-footer"><span><Icon name="spark" size={16} /> Без регистрации. Условия можно изменить.</span><button className="button primary" onClick={() => go(2)}>Указать условия <Icon name="arrow" size={18} /></button></div>
    </section>}

    {step === 2 && <form className="finder-stage finder-conditions" onSubmit={(event) => { event.preventDefault(); if (valid) go(3); }}>
      <div className="finder-stage-title"><div><span className="eyebrow">02 / Условия</span><h2>Впишемся в ваш план.</h2></div><span className="finder-scene-tag"><Icon name={scene.icon} size={16} />{scene.short}</span></div>
      <div className="finder-condition-grid">
        <label><span><Icon name="calendar" size={17} /> Дата съёмки</span><input aria-label="Дата съёмки" type="date" required min={astanaDate()} max={astanaDate(90)} value={criteria.date} onChange={(e) => update("date", e.target.value)} /><small>Ближайшие 90 дней · время Астаны</small></label>
        <label><span><Icon name="clock" size={17} /> Длительность</span><select aria-label="Длительность съёмки" value={criteria.duration} onChange={(e) => update("duration", Number(e.target.value))}>{[1,2,3,4,5,6,7,8].map((n) => <option key={n} value={n}>{n} ч</option>)}</select><small>Включая подготовку и сборы</small></label>
        <label><span><Icon name="users" size={17} /> Участников</span><select aria-label="Участников" value={criteria.crew} onChange={(e) => update("crew", Number(e.target.value))}>{Array.from({ length: 25 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} чел.</option>)}</select><small>Вся команда, модели и гости</small></label>
        <label><span><Icon name="wallet" size={17} /> Бюджет всей аренды, ₸</span><input aria-label="Бюджет всей аренды" type="number" min={0} max={9999999} step={1} placeholder="Без ограничения" value={criteria.budget} onChange={(e) => update("budget", e.target.value)} /><small>{criteria.budget && validBudget ? `До ${money(Math.floor(Number(criteria.budget) / criteria.duration))} в час` : "Пустое поле — без ограничения"}</small></label>
      </div>
      <fieldset className="finder-amenities"><legend>Что обязательно должно быть?</legend><p>Покажем только площадки со всеми выбранными удобствами.</p><div>{amenities.map((name) => <label key={name}><input type="checkbox" checked={criteria.amenities.includes(name)} onChange={(e) => update("amenities", e.target.checked ? [...criteria.amenities, name] : criteria.amenities.filter((item) => item !== name))} /><span>{name}</span></label>)}</div></fieldset>
      <div className="finder-stage-footer"><button type="button" className="text-link" onClick={() => go(1)}><Icon name="left" size={17} /> Изменить идею</button><button className="button primary" type="submit">Найти подходящее <Icon name="search" size={18} /></button></div>
    </form>}

    {step === 3 && <section className="finder-results" aria-labelledby="finder-result-title">
      <div className="finder-result-heading"><div><span className="eyebrow">03 / Ваша подборка</span><h2 id="finder-result-title">Место для вашей идеи.</h2><p>{scene.short} · {validDate ? dateLabel(criteria.date) : "Уточните дату"} · {criteria.duration} ч · {criteria.crew} чел.{criteria.budget && validBudget ? ` · до ${money(Number(criteria.budget))}` : ""}</p></div><button className="button" onClick={() => go(2)}><Icon name="sliders" size={17} /> Изменить условия</button></div>
      {!valid ? <ErrorBox>Проверьте дату и бюджет на шаге «Условия».</ErrorBox> : !current ? <div className="finder-loading"><Loading text="Сверяем условия и свободное время…" /><div className="finder-skeleton" aria-hidden="true" /></div> : current.error ? <div className="finder-stage"><ErrorBox>{current.error}</ErrorBox><button className="button" onClick={() => setRefresh((n) => n + 1)}>Повторить поиск</button></div> : !data.locations.length ? <div className="finder-no-results"><Icon name="search" size={38} /><h3>Точного совпадения пока нет.</h3><p>На выбранную дату нет свободных площадок, которые отвечают всем условиям. Попробуйте другую дату, увеличьте бюджет или уберите часть обязательных удобств.</p><button className="button primary" onClick={() => go(2)}>Скорректировать условия <Icon name="arrow" size={18} /></button><Link to="/planner" className="text-link">Посмотреть расписание на неделю</Link></div> : <>
        <div className="finder-result-bar"><span><Icon name="check" size={16} /> Найдено: {data.locations.length} из {data.catalogCount}</span><button onClick={async () => { try { await navigator.clipboard.writeText(window.location.origin + path); setShare(path); } catch { setShare("manual:" + path); } }}><Icon name="share" size={16} />{share === path ? "Ссылка скопирована" : "Поделиться подборкой"}</button></div>
        {share === "manual:" + path && <label className="compare-share">Скопируйте ссылку<input readOnly value={window.location.origin + path} onFocus={(e) => e.target.select()} /></label>}
        <div className="finder-result-list">{data.locations.map((loc, index) => <article key={loc.id} className={index === 0 ? "finder-result featured" : "finder-result"}>
          <Link className="finder-result-photo" to={detailPath(loc.id)}><img src={locationImage(loc)} alt={loc.name} loading="lazy" /><span>{String(index + 1).padStart(2, "0")} / {loc.type}</span></Link>
          <div className="finder-result-body"><div className="finder-result-top"><div>{index === 0 && loc.matchedPreferences.length > 0 && <span className="finder-recommendation">Больше совпадений со сценарием</span>}<h3><Link to={detailPath(loc.id)}>{loc.name}</Link></h3></div><div className="finder-result-price"><strong>{money(loc.total)}</strong><small>за {criteria.duration} ч · {money(loc.price)} / час</small></div></div>
            <p>{loc.shortDescription}</p><div className="finder-reasons">{loc.matchedPreferences.map((name) => <span key={name}><Icon name="check" size={13} />{name}</span>)}<span><Icon name="users" size={13} />До {loc.capacity} чел.</span></div>
            <div className="finder-result-times"><span>Свободное начало · {criteria.duration} ч</span><div>{loc.times.slice(0, 5).map((time) => <Link key={time} to={detailPath(loc.id, time)} aria-label={`${loc.name}: ${time}, ${criteria.duration} ч`}>{time}</Link>)}{loc.times.length > 5 && <Link to={detailPath(loc.id)}>Ещё {loc.times.length - 5}</Link>}</div></div>
            <div className="finder-result-actions"><Link to={detailPath(loc.id)} className="text-link">Выбрать время <Icon name="arrow" size={16} /></Link><button aria-pressed={selected.includes(loc.id)} disabled={!selected.includes(loc.id) && selected.length >= COMPARE_LIMIT} onClick={() => toggleCompare(loc.id)}><Icon name={selected.includes(loc.id) ? "check" : "compare"} size={16} />{selected.includes(loc.id) ? "В сравнении" : "К сравнению"}</button></div>
          </div>
        </article>)}</div>
        <div className="finder-method"><Icon name="sliders" size={20} /><p><strong>Почему именно эти площадки?</strong> Сначала проверяем вместимость, бюджет, обязательные удобства и свободное время. Затем ставим выше площадки с характеристиками для выбранного формата. При равном совпадении — сначала более доступные. Свободное время повторно проверяется при отправке заявки.</p></div>
        <button className="button finder-refresh" onClick={() => setRefresh((n) => n + 1)}><Icon name="refresh" size={17} /> Обновить свободные часы</button>
      </>}
    </section>}
  </div>;
}
