import React, { useState } from "react";
import { daySchedule, preparationItems } from "./shoot-day.mjs";
import { Icon } from "./ui";
import TimingTools from "./TimingTools";
import OnSetMode from "./OnSetMode";
import "./onset.css";

export default function ShootDay({ plan, duration, update, projectTitle, shots = [], toggleShot }) {
  const [title, setTitle] = useState("");
  const [minutes, setMinutes] = useState("15");
  const schedule = daySchedule(plan, duration);
  const changeTasks = (tasks) => update({ ...plan, tasks });
  function move(index, offset) {
    const tasks = [...plan.tasks];
    [tasks[index], tasks[index + offset]] = [tasks[index + offset], tasks[index]];
    changeTasks(tasks);
  }
  return <section className="shoot-day" aria-labelledby="shoot-day-title">
    <div className="shoot-day-heading"><div><span className="eyebrow">План, который можно взять на площадку</span><h2 id="shoot-day-title">Всё по времени.<br /><em>Всё под рукой.</em></h2></div><div className="shoot-day-launch"><p>Разложите съёмку на этапы и проверьте подготовку. На площадке откройте крупный таймер и шот-лист.</p><OnSetMode key={JSON.stringify([plan.start, duration, plan.tasks])} plan={plan} duration={duration} title={projectTitle} shots={shots} toggleShot={toggleShot} /></div></div>
    <div className="shoot-day-grid">
      <div className="day-timeline director-panel">
        <div className="day-panel-heading"><h3><Icon name="clock" size={20} /> Съёмочный день</h3><label>Планируемое начало<select aria-label="Планируемое начало" value={plan.start} onChange={(e) => update({ ...plan, start: e.target.value })}>{Array.from({ length: 12 }, (_, i) => `${String(i + 9).padStart(2, "0")}:00`).map((time) => <option key={time}>{time}</option>)}</select></label></div>
        <div className="day-time-summary"><strong>{plan.start} <span>—</span> {schedule.end}</strong><span>{duration} ч аренды · {schedule.used} мин в плане</span></div>
        <div className="day-capacity" aria-label={`В плане ${schedule.used} из ${duration * 60} минут`}><span style={{ width: `${Math.min(100, schedule.used / (duration * 60) * 100)}%` }} className={schedule.overrun ? "over" : ""} /></div>
        <div className={schedule.overrun || schedule.afterClosing ? "day-balance warning" : "day-balance"} role="status">{schedule.overrun ? `План превышает аренду на ${schedule.overrun} мин. Сократите этапы или увеличьте длительность.` : schedule.remaining ? `Резерв на паузы и непредвиденное: ${schedule.remaining} мин.` : "Все этапы укладываются в аренду."}{schedule.afterClosing > 0 && <span>План выходит за рабочее время студии: завершите до 21:00.</span>}</div>
        <TimingTools plan={plan} duration={duration} update={update} />
        <ol className="day-tasks">{schedule.rows.map((task, index) => <li key={task.id} className={task.outsideRental ? "over" : ""}>
          <div className="day-task-time"><b>{task.from}</b><span>{task.through}</span></div>
          <div className="day-task-info"><strong>{task.title}</strong><div className="day-task-duration"><label><input key={task.minutes} aria-label={`Минут на этап: ${task.title}`} type="number" min={1} max={480} step={1} defaultValue={task.minutes} onBlur={(event) => {
            const value = event.target.valueAsNumber;
            if (Number.isInteger(value) && value >= 1 && value <= 480) changeTasks(plan.tasks.map((item) => item.id === task.id ? { ...item, minutes: value } : item));
            else event.target.value = task.minutes;
          }} /> мин</label><input aria-label={`Длительность этапа: ${task.title}`} type="range" min={1} max={480} value={task.minutes} onChange={(e) => changeTasks(plan.tasks.map((item) => item.id === task.id ? { ...item, minutes: Number(e.target.value) } : item))} /></div></div>
          <div className="day-task-actions"><button aria-label={`Поднять этап: ${task.title}`} disabled={index === 0} onClick={() => move(index, -1)}><Icon name="up" size={15} /></button><button aria-label={`Опустить этап: ${task.title}`} disabled={index === plan.tasks.length - 1} onClick={() => move(index, 1)}><Icon name="down" size={15} /></button><button aria-label={`Удалить этап: ${task.title}`} onClick={() => changeTasks(plan.tasks.filter((item) => item.id !== task.id))}><Icon name="close" size={15} /></button></div>
        </li>)}</ol>
        {!plan.tasks.length && <p className="day-empty">Добавьте первый этап — время начала и завершения рассчитается автоматически.</p>}
        <form className="day-add" onSubmit={(e) => { e.preventDefault(); const length = Number(minutes); if (!title.trim() || !Number.isInteger(length) || length < 1 || length > 480 || plan.tasks.length >= 12) return; changeTasks([...plan.tasks, { id: crypto.randomUUID(), title: title.trim(), minutes: length }]); setTitle(""); }}>
          <label>Новый этап<input maxLength={100} required placeholder="Например, смена образа" value={title} onChange={(e) => setTitle(e.target.value)} /></label><label>Минут<input type="number" required min={1} max={480} step={1} value={minutes} onChange={(e) => setMinutes(e.target.value)} /></label><button type="submit" className="button" aria-label="Добавить этап" disabled={!title.trim() || plan.tasks.length >= 12}><Icon name="plus" size={19} /></button>
        </form><p className="day-note">До 12 этапов. Это план подготовки; начало аренды выбирается в расписании площадки.</p>
      </div>
      <div className="day-preparation director-panel"><div className="day-panel-heading"><h3><Icon name="checklist" size={20} /> Перед выходом</h3><span>{plan.prepared.length}/{preparationItems.length}</span></div><p>Мелочи, которые легко забыть.<br />Отметьте то, что уже готово.</p><div className="day-prep-progress"><span style={{ width: `${plan.prepared.length / preparationItems.length * 100}%` }} /></div><ul>{preparationItems.map((item) => <li key={item.id}><label><input type="checkbox" checked={plan.prepared.includes(item.id)} onChange={(e) => update({ ...plan, prepared: e.target.checked ? [...plan.prepared, item.id] : plan.prepared.filter((id) => id !== item.id) })} /><span>{item.text}</span></label></li>)}</ul><div className="day-ready" role="status"><Icon name={plan.prepared.length === preparationItems.length ? "check" : "spark"} size={24} /><strong>{plan.prepared.length === preparationItems.length ? "По чек-листу всё готово." : "Спокойнее, когда есть план."}</strong><p>Скачайте бриф с таймингом и отметками подготовки и отправьте его команде.</p></div></div>
    </div>
  </section>;
}
