import React from "react";
import { astanaDate, dateLabel, locationImage, money } from "./lib";
import { Icon, Link } from "./ui";
import { daySchedule } from "./shoot-day.mjs";

export default function DirectorSpace({ brief, locations, update }) {
  const space = locations.find((item) => item.id === brief.locationId);
  const schedule = daySchedule(brief.dayPlan, brief.duration);
  const dateValid = brief.date >= astanaDate() && brief.date <= astanaDate(90);
  const crewOver = space && brief.crew > space.capacity;
  const budgetOver = space && brief.budget > 0 && space.price * brief.duration > brief.budget;
  const path = space && `/locations/${space.id}?` + new URLSearchParams({ date: brief.date, duration: brief.duration, time: brief.dayPlan.start, crew: brief.crew, budget: brief.budget });
  return <section className={`director-space ${space ? "selected" : ""}`} aria-labelledby="plan-space-title">
    {space ? <img src={locationImage(space)} alt={space.name} /> : <div className="director-space-placeholder"><Icon name="pin" size={34} /></div>}
    <div className="director-space-content"><div className="director-space-heading"><div><span className="eyebrow">ПЛОЩАДКА ЭТОГО ПЛАНА</span><h2 id="plan-space-title">{space?.name || "Привяжем место к идее."}</h2></div><label>Площадка плана<select aria-label="Площадка плана" value={brief.locationId} onChange={(event) => update("locationId", event.target.value)}><option value="">Ещё не выбрана</option>{locations.map((loc) => <option value={loc.id} key={loc.id}>{loc.name}</option>)}</select></label></div>
      {space ? <><div className="director-space-facts"><span><Icon name="calendar" size={14} />{dateLabel(brief.date)}</span><span><Icon name="clock" size={14} />{brief.dayPlan.start} — {schedule.end}</span><span><Icon name="users" size={14} />до {space.capacity} чел.</span><strong>{money(space.price * brief.duration)} <small>за аренду</small></strong></div>{(crewOver || budgetOver || !dateValid || schedule.afterClosing > 0) && <p className="director-space-warning" role="status">{crewOver && `Команда больше вместимости на ${brief.crew - space.capacity} чел. `}{budgetOver && `Аренда выше бюджета на ${money(space.price * brief.duration - brief.budget)}. `}{!dateValid && "Для новой заявки выберите дату в ближайшие 90 дней. "}{schedule.afterClosing > 0 && "Тайминг выходит за рабочее время студии."}</p>}<div className="director-space-bottom"><p>Площадка сохранена в плане. Доступность проверяется отдельно; план не изменяет существующую заявку.</p>{dateValid && <Link className="text-link" to={path}>Проверить выбранное время <Icon name="arrow" size={15} /></Link>}</div></> : <p className="director-space-empty">Выберите площадку здесь или перейдите из её карточки. Она сохранится вместе с датой и таймингом и попадёт в лист для команды.</p>}
    </div>
  </section>;
}
