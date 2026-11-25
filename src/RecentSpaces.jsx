import React, { useEffect, useState } from "react";
import { dateLabel, locationImage, money } from "./lib";
import { readRecent, recentChoicePath } from "./recent.mjs";
import { Icon, Link } from "./ui";

export default function RecentSpaces({ locations }) {
  const [recent, setRecent] = useState(readRecent);
  useEffect(() => {
    const refresh = () => setRecent(readRecent());
    window.addEventListener("storage", refresh);
    window.addEventListener("semka-recent-changed", refresh);
    return () => { window.removeEventListener("storage", refresh); window.removeEventListener("semka-recent-changed", refresh); };
  }, []);
  const choice = recent.choice;
  const chosenLocation = choice && locations.find((loc) => loc.id === choice.id);
  const seen = recent.seen.map((id) => locations.find((loc) => loc.id === id)).filter(Boolean);
  const otherSeen = seen.filter((loc) => loc.id !== chosenLocation?.id);
  if (!chosenLocation && !seen.length) return null;
  return <section className="return-visit section" aria-labelledby="return-title">
    <div className="return-heading"><div><span className="eyebrow">Ваша следующая история</span><h2 id="return-title">Продолжим с того же кадра?</h2></div><span><Icon name="clock" size={15} /> Сохранено в этом браузере</span></div>
    <div className="return-grid">
      {chosenLocation ? <article className="return-choice"><img src={locationImage(chosenLocation)} alt={chosenLocation.name} /><div><span className="return-kicker">Вы выбрали время</span><h3>{chosenLocation.name}</h3><p>{dateLabel(choice.date)} · {choice.time} · {choice.duration} ч</p><strong>{money(chosenLocation.price * choice.duration)} <small>за аренду</small></strong><Link className="button primary" to={recentChoicePath(choice)}>Вернуться к выбору <Icon name="arrow" size={16} /></Link><small className="return-note">Доступность проверим заново. Заявка ещё не отправлена.</small></div></article> : <div className="return-invitation"><Icon name="spark" size={25} /><h3>Идея уже ближе.</h3><p>Вы смотрели эти пространства. Сравните их или найдите свободные часы под вашу съёмку.</p><Link className="button primary" to="/discover">Продолжить подбор <Icon name="arrow" size={16} /></Link></div>}
      <div className="return-seen"><h3>{otherSeen.length ? "Ещё из просмотренного" : "Что можно сделать дальше"}</h3>{otherSeen.length ? otherSeen.slice(0, 3).map((loc) => <Link key={loc.id} to={`/locations/${loc.id}`}><img src={locationImage(loc)} alt="" /><span><strong>{loc.name}</strong><small>{loc.area} м² · до {loc.capacity} чел.</small></span><span className="return-seen-price">{money(loc.price)}<small>/ час</small></span><Icon name="diagonal" size={15} /></Link>) : [
        { icon: "compare", title: "Сопоставить варианты", text: "Стоимость, вместимость и удобства", path: "/compare?" + new URLSearchParams({ locations: chosenLocation.id }) },
        { icon: "calendar", title: "Посмотреть всю неделю", text: "Свободные часы выбранной площадки", path: "/planner?" + new URLSearchParams({ locations: chosenLocation.id, date: choice.date, duration: choice.duration }) },
        { icon: "checklist", title: "Подготовить съёмочный день", text: "Тайминг, шот-лист и чек-лист", path: "/director?" + new URLSearchParams({ date: choice.date, duration: choice.duration, time: choice.time, location: choice.id, ...(choice.crew ? { crew: choice.crew } : {}), ...(choice.budget !== undefined ? { budget: choice.budget } : {}), ...(choice.scene ? { scene: choice.scene } : {}) }) },
      ].map((item) => <Link className="return-action" key={item.icon} to={item.path}><span className="return-action-icon"><Icon name={item.icon} size={20} /></span><span><strong>{item.title}</strong><small>{item.text}</small></span><Icon name="arrow" size={16} /></Link>)}</div>
    </div>
  </section>;
}
