import React, { useState } from "react";
import { Icon } from "./ui";
import { daySchedule, redistributePlan } from "./shoot-day.mjs";

export default function TimingTools({ plan, duration, update }) {
  const [preview, setPreview] = useState(false);
  const [reserve, setReserve] = useState(10);
  const [undo, setUndo] = useState(null);
  const [notice, setNotice] = useState(null);
  const proposed = redistributePlan(plan, duration, reserve);
  const schedule = daySchedule(plan, duration);
  const canUndo = undo && undo.duration === duration && undo.applied === JSON.stringify(plan.tasks);
  const unchanged = JSON.stringify(plan.tasks) === JSON.stringify(proposed.tasks);
  return <div className="timing-tools">
    <div className="timing-tools-heading"><div><Icon name="sliders" size={18} /><span>Время с запасом</span></div><button className="text-link" disabled={!plan.tasks.length} onClick={() => { setPreview((value) => !value); setNotice(null); }}>{preview ? "Закрыть расчёт" : "Распределить время"}</button></div>
    <div className="timing-ribbon" aria-label="Распределение минут в плане">{schedule.rows.map((row, index) => <div key={row.id} style={{ flex: `${row.minutes} 1 0%` }} className={row.outsideRental ? "over" : `tone-${index % 4}`} title={`${row.title}: ${row.minutes} мин`}><span>{row.minutes} м</span></div>)}{schedule.remaining > 0 && <div className="reserve" style={{ flex: `${schedule.remaining} 1 0%` }} title={`Резерв: ${schedule.remaining} мин`}><span>{schedule.remaining} м</span></div>}</div>
    <p className="timing-ribbon-note">Этапы: {schedule.used} мин · аренда: {duration * 60} мин · {schedule.overrun ? `превышение ${schedule.overrun} мин` : `резерв ${schedule.remaining} мин`}</p>
    {preview && <div className="timing-preview"><label>Оставить резерв<select aria-label="Резерв съёмочного дня" value={reserve} onChange={(event) => setReserve(Number(event.target.value))}>{[0, 5, 10, 15, 30].map((value) => <option key={value} value={value}>{value} мин</option>)}</select></label><p>Длительности изменятся пропорционально, с округлением до целых минут. У каждого этапа останется минимум одна минута. Порядок и названия сохранятся.</p><ol>{plan.tasks.map((task, index) => <li key={task.id}><span>{task.title}</span><small>{task.minutes} <Icon name="arrow" size={12} /> <b>{proposed.tasks[index].minutes} мин</b></small></li>)}</ol><div className="timing-preview-actions"><button className="button primary" disabled={unchanged} onClick={() => { setUndo({ tasks: plan.tasks.map((task) => ({ ...task })), applied: JSON.stringify(proposed.tasks), duration }); update({ ...plan, tasks: proposed.tasks }); setPreview(false); setNotice({ text: `Тайминг пересчитан. Резерв — ${reserve} мин.`, signature: JSON.stringify(proposed.tasks), duration }); }}>Применить тайминг <Icon name="check" size={15} /></button><button className="text-link" onClick={() => setPreview(false)}>Отмена</button></div></div>}
    {notice && notice.signature === JSON.stringify(plan.tasks) && notice.duration === duration && <p className="timing-notice" role="status">{notice.text}</p>}
    {canUndo && <button className="text-link timing-undo" onClick={() => { update({ ...plan, tasks: undo.tasks }); setUndo(null); setNotice({ text: "Прежние длительности восстановлены.", signature: JSON.stringify(undo.tasks), duration }); }}>Вернуть прежний тайминг <Icon name="left" size={13} /></button>}
  </div>;
}
