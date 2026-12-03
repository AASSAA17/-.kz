import React, { useEffect, useState } from "react";
import { astanaDate, dateLabel, locationImage, money } from "./lib";
import { COMPARE_LIMIT, compareLocations, comparisonSettings } from "./comparison.mjs";
import { ErrorBox, Icon, Link, Loading } from "./ui";
import { briefSettings, briefQuery } from './brief-links.mjs';

export default function Compare(props) {
  if (props.error) return <section className="section"><ErrorBox>{props.error}</ErrorBox><button className="button" onClick={props.retry}>Загрузить площадки снова</button></section>;
  if (!props.locations.length) return <Loading text="Готовим сравнение площадок…" />;
  return <Comparison {...props} />;
}

function Comparison({ locations, selected, toggle }) {
  const linked = briefSettings(window.location.search, astanaDate(), astanaDate(90), astanaDate(1));
  const fromBrief = new URLSearchParams(window.location.search).get('from') === 'brief';
  const [settings, setSettings] = useState(() => comparisonSettings(window.location.search, astanaDate(), astanaDate(90)));
  const [differences, setDifferences] = useState(false);
  const [share, setShare] = useState(null);
  const dateError = settings.date && !comparisonSettings(new URLSearchParams({ date: settings.date }), astanaDate(), astanaDate(90)).date
    ? "Выберите дату от сегодняшнего дня до 90 дней вперёд." : "";
  const items = compareLocations(selected.map((id) => locations.find((loc) => loc.id === id)).filter(Boolean), settings);
  const update = (key, value) => setSettings((previous) => ({ ...previous, [key]: value }));
  const query = new URLSearchParams({ locations: items.map((item) => item.id).join(","), duration: settings.duration, crew: settings.crew, budget: settings.budget });
  if (settings.date) query.set("date", settings.date);
  if (fromBrief) { query.set('from','brief'); if (linked.time) query.set('time',linked.time); if(linked.quiet) query.set('quiet','true'); if(linked.demo) query.set('demo','true'); }
  const path = "/compare?" + query;
  const shareUrl = window.location.origin + path;
  function detailPath(id) {
    const params = new URLSearchParams({ duration: settings.duration, crew: settings.crew, budget: settings.budget });
    if (fromBrief) { params.set('from','brief'); if (linked.time) params.set('time',linked.time); if(linked.quiet) params.set('quiet','true'); if(linked.demo) params.set('demo','true'); }
    if (settings.date && !dateError) params.set("date", settings.date);
    return `/locations/${id}?${params}`;
  }
  const planParams = new URLSearchParams({ locations: items.map((item) => item.id).join(","), duration: settings.duration });
  if (settings.date) planParams.set("date", settings.date);
  const amenities = [...new Set(items.flatMap((item) => item.amenities || []))];
  const rows = [
    { name: 'Тишина для записи речи', values: items.map(item => item.quiet === 'confirmed' ? 'Подтверждена владельцем' : item.quiet === 'no' ? 'Возможен шум' : 'Не подтверждена'), warnings: items.map(item => linked.quiet && item.quiet !== 'confirmed') },
    { name: `Аренда за ${settings.duration} ч`, values: items.map((item) => money(item.total)), kind: "price" },
    { name: "На участника", values: items.map((item) => money(item.perPerson)) },
    { name: "Площадь", values: items.map((item) => `${item.area} м²`) },
    { name: "Вместимость", values: items.map((item) => `До ${item.capacity} чел.`) },
    { name: "Ваша команда", values: items.map((item) => item.fitsCrew ? "Помещается" : "Превышает вместимость"), warnings: items.map((item) => !item.fitsCrew) },
    ...(settings.budget ? [{ name: "Ваш бюджет", values: items.map((item) => item.fitsBudget ? "В пределах бюджета" : `Превышение на ${money(item.total - settings.budget)}`), warnings: items.map((item) => !item.fitsBudget) }] : []),
    ...amenities.map((name) => ({ name, values: items.map((item) => item.amenities?.includes(name) ? "Есть" : "Не указано"), kind: "amenity" })),
  ];
  const visibleRows = differences && items.length > 1 ? rows.filter((row) => new Set(row.values).size > 1) : rows;

  useEffect(() => {
    window.history.replaceState(window.history.state, "", path);
  }, [path]);
  useEffect(() => {
    const restore = () => setSettings(comparisonSettings(window.location.search, astanaDate(), astanaDate(90)));
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);

  return <div className="comparison section">
    <Link to={fromBrief ? '/brief?' + briefQuery({ ...linked, ...settings }) : '/#locations'} className="back-link">{fromBrief ? '← Вернуться к брифу' : '← Вернуться к локациям'}</Link>
    <header className="comparison-heading">
      <div><div className="eyebrow">Меньше вкладок. Больше ясности.</div><h1>Выберите своё<br /><em>пространство.</em></h1></div>
      <p>Сравните площадки под одну съёмку: от стоимости аренды до света и гримёрной.</p>
    </header>
    <section className="compare-controls" aria-label="Параметры съёмки">
      <label>Длительность<select aria-label="Длительность" value={settings.duration} onChange={(e) => update("duration", Number(e.target.value))}>{[1,2,3,4,5,6,7,8].map((n) => <option key={n} value={n}>{n} ч</option>)}</select></label>
      <label>Участников<select aria-label="Участников" value={settings.crew} onChange={(e) => update("crew", Number(e.target.value))}>{Array.from({ length: 25 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} чел.</option>)}</select></label>
      <label>Бюджет аренды<select aria-label="Бюджет аренды" value={settings.budget} onChange={(e) => update("budget", Number(e.target.value))}><option value={0}>Без ограничения</option>{[...new Set([25000,35000,50000,80000,150000, settings.budget].filter(Boolean))].sort((a,b) => a-b).map((n) => <option key={n} value={n}>{money(n)}</option>)}</select></label>
      <label>Дата · по желанию<input aria-label="Дата · по желанию" aria-invalid={Boolean(dateError)} aria-describedby={dateError ? "compare-date-error" : undefined} type="date" min={astanaDate()} max={astanaDate(90)} value={settings.date} onChange={(e) => update("date", e.target.value)} /></label>
    </section>
    {dateError && <div id="compare-date-error"><ErrorBox>{dateError}</ErrorBox></div>}
    <div className="compare-picker" aria-label="Площадки для сравнения">
      <span aria-live="polite">Выбрано {items.length} из {COMPARE_LIMIT}</span>
      {locations.map((loc) => <button key={loc.id} type="button" aria-pressed={selected.includes(loc.id)} disabled={!selected.includes(loc.id) && items.length >= COMPARE_LIMIT} onClick={() => toggle(loc.id)}>
        <Icon name={selected.includes(loc.id) ? "check" : "plus"} size={15} /> {loc.name}
      </button>)}
    </div>
    {items.length > 0 ? <>
      <div className="compare-toolbar">
        <label><input type="checkbox" checked={differences} disabled={items.length < 2} onChange={(e) => setDifferences(e.target.checked)} /> Только отличия</label>
        <button className="button" disabled={Boolean(dateError)} onClick={async () => { try { await navigator.clipboard.writeText(shareUrl); setShare({ path, copied: true }); } catch { setShare({ path, copied: false }); } }}><Icon name="share" size={17} />{share?.path === path && share.copied ? "Ссылка скопирована" : "Поделиться сравнением"}</button>
      </div>
      {share?.path === path && !share.copied && <label className="compare-share">Скопируйте ссылку<input readOnly value={shareUrl} onFocus={(event) => event.target.select()} /></label>}
      <p className="compare-mobile-hint"><Icon name="arrow" size={15} /> Прокрутите таблицу вправо, чтобы увидеть остальные площадки.</p>
      <div className="compare-scroll" role="region" aria-label="Таблица сравнения. На узком экране прокручивается по горизонтали" tabIndex={0}>
        <table className="compare-table">
          <caption className="sr-only">Сравнение площадок для {settings.crew} участников на {settings.duration} ч{settings.date && !dateError ? ", " + dateLabel(settings.date) : ""}</caption>
          <thead><tr><th scope="col"><span className="compare-corner">Всё важное<br />в одном кадре.</span><small>До трёх площадок</small></th>{items.map((item) => <th scope="col" key={item.id}>
            <div className="compare-photo"><Link to={detailPath(item.id)}><img src={locationImage(item)} alt={item.name} /></Link><button aria-label={"Убрать из сравнения: " + item.name} onClick={() => toggle(item.id)}><Icon name="close" size={15} /></button></div>
            <span className="compare-type">{item.type}</span><Link className="compare-name" to={detailPath(item.id)}>{item.name}</Link>
            <span className={item.bestPrice ? "compare-badge best" : "compare-badge"}>{item.bestPrice ? "Лучшая цена под ваши условия" : !item.fitsCrew || !item.fitsBudget ? "Проверьте ограничения ниже" : "Подходит по бюджету и команде"}</span>
          </th>)}</tr></thead>
          <tbody>{visibleRows.map((row) => <tr key={row.name} className={row.kind === "price" ? "compare-price-row" : ""}><th scope="row">{row.name}</th>{row.values.map((value, index) => <td key={items[index].id} className={row.warnings?.[index] ? "compare-warning" : row.kind === "amenity" && value === "Не указано" ? "compare-unspecified" : ""}>{row.kind === "amenity" && value === "Есть" && <Icon name="check" size={15} />}{value}</td>)}</tr>)}</tbody>
        </table>
      </div>
      {differences && items.length > 1 && !visibleRows.length && <p className="panel-note">По выбранным характеристикам площадки совпадают.</p>}
      <div className="compare-next">
        <div><strong>Место выбрали. Теперь — время.</strong><p>Проверьте свободные часы для этой подборки в одном расписании.</p></div>
        {dateError ? <button className="button primary" disabled>Уточните дату съёмки</button> : <Link className="button primary" to={"/planner?" + planParams}><Icon name="calendar" size={18} /> Проверить расписание <Icon name="arrow" size={18} /></Link>}
      </div>
      <p className="compare-footnote">Стоимость на участника — аренда, разделённая на размер команды, с округлением вверх до тенге. «Не указано» означает отсутствие сведений в каталоге. Подборка не гарантирует свободное время; доступность проверяется в расписании.</p>
    </> : <div className="compare-empty"><Icon name="compare" size={38} /><h2>Начните с двух фаворитов.</h2><p>Выберите площадки выше — стоимость и характеристики появятся здесь.</p></div>}
  </div>;
}

export function CompareTray({ locations, selected, toggle }) {
  const items = selected.map((id) => locations.find((loc) => loc.id === id)).filter(Boolean);
  if (!items.length) return null;
  return <aside className="compare-tray" aria-label="Выбранные площадки для сравнения">
    <div className="compare-tray-title"><Icon name="compare" size={20} /><span>Сравнение <b>{items.length}/3</b></span></div>
    <div className="compare-tray-items">{items.map((item) => <button key={item.id} aria-label={"Убрать из сравнения: " + item.name} onClick={() => toggle(item.id)}><img src={locationImage(item)} alt="" /><span>{item.name}</span><Icon name="close" size={14} /></button>)}</div>
    <Link to={"/compare?" + new URLSearchParams({ locations: items.map((item) => item.id).join(",") })} className="button primary">Сравнить{items.length > 1 ? ` · ${items.length}` : ""}<Icon name="arrow" size={17} /></Link>
  </aside>;
}
