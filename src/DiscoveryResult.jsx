import React, { useState } from "react";
import { dateLabel, locationImage, money } from "./lib";
import { COMPARE_LIMIT } from "./comparison.mjs";
import { Icon, Link } from "./ui";

const shortDay = (value) => new Date(`${value}T12:00:00+05:00`).toLocaleDateString("ru-RU", { day: "numeric", month: "short", timeZone: "Asia/Almaty" });
const variantPlural = new Intl.PluralRules("ru");
const variantLabel = (count) => ({ one: "вариант", few: "варианта", many: "вариантов", other: "варианта" })[variantPlural.select(count)];

export default function DiscoveryResult({ loc, index, criteria, selected, toggleCompare }) {
  const availability = loc.availability || [{ date: criteria.date, times: loc.times }];
  const [chosenDate, setChosenDate] = useState(availability[0].date);
  const activeDay = availability.find((day) => day.date === chosenDate) || availability[0];
  function detailPath(time) {
    const params = new URLSearchParams({ date: activeDay.date, duration: criteria.duration, crew: criteria.crew, budget: criteria.budget || 0, scene: criteria.scene });
    if (time) params.set("time", time);
    return `/locations/${loc.id}?${params}`;
  }
  return <article className={index === 0 ? "finder-result featured" : "finder-result"}>
    <Link className="finder-result-photo" to={detailPath()}><img src={locationImage(loc)} alt={loc.name} loading="lazy" /><span>{String(index + 1).padStart(2, "0")} / {loc.type}</span></Link>
    <div className="finder-result-body">
      <div className="finder-result-top"><div>{index === 0 && <span className="finder-recommendation">{criteria.days > 1 ? activeDay.date === availability[0].date ? "Ближайшая дата под ваши условия" : "Дата из вашей подборки" : loc.matchedPreferences.length ? "Больше совпадений со сценарием" : "Свободно по вашим условиям"}</span>}<h3><Link to={detailPath()}>{loc.name}</Link></h3></div><div className="finder-result-price"><strong>{money(loc.total)}</strong><small>за {criteria.duration} ч · {money(loc.price)} / час</small></div></div>
      <p>{loc.shortDescription}</p>
      <div className="finder-reasons">{loc.matchedPreferences.map((name) => <span key={name}><Icon name="check" size={13} />{name}</span>)}<span><Icon name="users" size={13} />До {loc.capacity} чел.</span></div>
      <div className="finder-result-times">
        <div className="result-date-heading"><Icon name="calendar" size={15} /><strong>{dateLabel(activeDay.date)}</strong><span>· {criteria.duration} ч</span></div>
        {criteria.days > 1 && <div className="result-date-options" aria-label={`Свободные даты: ${loc.name}`}>{availability.map((day) => <button key={day.date} type="button" aria-pressed={day.date === activeDay.date} onClick={() => setChosenDate(day.date)}><span>{shortDay(day.date)}</span><small>{day.times.length} {variantLabel(day.times.length)}</small></button>)}</div>}
        <span>Свободное начало съёмки</span>
        <div>{activeDay.times.slice(0, 5).map((time) => <Link key={time} to={detailPath(time)} aria-label={`${loc.name}: ${dateLabel(activeDay.date)}, ${time}, ${criteria.duration} ч`}>{time}</Link>)}{activeDay.times.length > 5 && <Link to={detailPath()}>Ещё {activeDay.times.length - 5}</Link>}</div>
      </div>
      <div className="finder-result-actions"><Link to={detailPath()} className="text-link">Выбрать время <Icon name="arrow" size={16} /></Link><button aria-pressed={selected.includes(loc.id)} disabled={!selected.includes(loc.id) && selected.length >= COMPARE_LIMIT} onClick={() => toggleCompare(loc.id)}><Icon name={selected.includes(loc.id) ? "check" : "compare"} size={16} />{selected.includes(loc.id) ? "В сравнении" : "К сравнению"}</button></div>
    </div>
  </article>;
}
