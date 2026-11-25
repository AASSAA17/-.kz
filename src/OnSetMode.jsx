import React, { useEffect, useRef, useState } from "react";
import { Icon } from "./ui";
import { daySchedule } from "./shoot-day.mjs";
import { createSession, formatStopwatch, sessionAction, stageElapsed } from "./onset-session.mjs";

export default function OnSetMode({ plan, duration, title = "", shots = [], toggleShot }) {
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState(() => createSession(plan.tasks));
  const [now, setNow] = useState(() => performance.now());
  const dialog = useRef(null);
  const schedule = daySchedule(plan, duration);
  const current = schedule.rows.find((row) => row.id === session.currentId);
  const elapsed = current ? stageElapsed(session, current.id, now) : 0;
  const total = plan.tasks.reduce((sum, task) => sum + stageElapsed(session, task.id, now), 0);
  const doneShots = shots.filter((shot) => shot.done).length;
  const running = session.startedAt !== null;
  function act(type, id) {
    const at = performance.now(); setNow(at);
    setSession((previous) => sessionAction(previous, { type, id, now: at }, plan.tasks));
  }
  useEffect(() => {
    if (open && !dialog.current.open) dialog.current.showModal();
    if (!open && dialog.current.open) dialog.current.close();
  }, [open]);
  useEffect(() => {
    if (!open || !running) return;
    const timer = setInterval(() => setNow(performance.now()), 1000);
    return () => clearInterval(timer);
  }, [open, running]);
  function close() { act("pause"); setOpen(false); }
  return <>
    <button className="button primary onset-launch" disabled={!plan.tasks.length && !shots.length} onClick={() => { setNow(performance.now()); setOpen(true); }}><Icon name="camera" size={18} /> На площадке <Icon name="expand" size={16} /></button>
    <dialog ref={dialog} className="onset-dialog" aria-labelledby="onset-title" onClose={close}>
      <header className="onset-header"><div><span className="eyebrow">РЕЖИМ СЪЁМКИ / СЪЁМКА.KZ</span><h2 id="onset-title">{title.trim() || "Ваша история в кадре"}</h2><p>План аренды: {plan.start} — {schedule.end} · {duration} ч</p></div><button className="button" onClick={close}><Icon name="close" size={17} /> К плану</button></header>
      <div className="onset-stats"><span><b>{session.completed.length}/{plan.tasks.length}</b> этапов завершено</span><span><b>{doneShots}/{shots.length}</b> кадров снято</span><span><b>{formatStopwatch(total)}</b> на этапах без пауз</span></div>
      <div className="onset-grid"><section className="onset-clock-panel" aria-labelledby="onset-stage-title"><span className="eyebrow">{current ? "СЕЙЧАС В РАБОТЕ" : plan.tasks.length ? "ЭТАПЫ ЗАВЕРШЕНЫ" : "СНАЧАЛА ДОБАВЬТЕ ЭТАПЫ В ПЛАН"}</span><h3 id="onset-stage-title">{current?.title || (plan.tasks.length ? "День по вашему сценарию." : "Здесь появится таймер этапа.")}</h3><div className={`onset-clock ${current && elapsed > current.minutes * 60000 ? "over" : ""}`} role="timer" aria-label="Время текущего этапа">{formatStopwatch(elapsed)}</div>{current && <><p className="onset-clock-caption">План: {current.minutes} мин · {running ? "таймер идёт" : "на паузе"}{elapsed > current.minutes * 60000 && <strong>Сверх плана: {Math.ceil((elapsed - current.minutes * 60000) / 60000)} мин</strong>}</p><div className="onset-meter"><span style={{ width: `${Math.min(100, elapsed / (current.minutes * 60000) * 100)}%` }} /></div><div className="onset-clock-actions"><button className="button primary" onClick={() => act(running ? "pause" : "start")}><Icon name={running ? "pause" : "play"} size={18} />{running ? "Пауза" : elapsed ? "Продолжить этап" : "Начать этап"}</button><button className="button" onClick={() => act("finish")}><Icon name="check" size={16} /> Завершить этап</button></div></>}
        <ol className="onset-stages">{schedule.rows.map((row, index) => <li key={row.id}><button aria-pressed={row.id === session.currentId} onClick={() => act("select", row.id)}><span>{session.completed.includes(row.id) ? <Icon name="check" size={14} /> : String(index + 1).padStart(2, "0")}</span><strong>{row.title}<small>{row.from} — {row.through} · план</small></strong><b>{formatStopwatch(stageElapsed(session, row.id, now))}</b></button></li>)}</ol>
        {!current && plan.tasks.length > 0 && <button className="button" onClick={() => act("reset")}>Начать новый проход <Icon name="refresh" size={15} /></button>}
      </section><section className="onset-shots" aria-labelledby="onset-shots-title"><div><span className="eyebrow">НЕ УПУСТИТЬ ГЛАВНОЕ</span><h3 id="onset-shots-title">Кадр за кадром.</h3><p>Отмечайте снятое. Эти отметки сохраняются в вашем проекте.</p></div>{shots.length ? <ul>{shots.map((shot, index) => <li key={shot.id}><label className={shot.done ? "done" : ""}><input type="checkbox" checked={shot.done} onChange={() => toggleShot(shot.id)} /><span><small>КАДР {String(index + 1).padStart(2, "0")}</small><strong>{shot.text}</strong></span></label></li>)}</ul> : <div className="onset-empty"><Icon name="camera" size={30} /><p>Шот-лист пока пуст. Вернитесь к плану и добавьте кадры.</p></div>}</section></div>
      <footer className="onset-footer"><Icon name="clock" size={15} /><p>Закрытие режима ставит таймер на паузу. Обновление страницы, смена проекта или изменение тайминга сбрасывают его. Отметки кадров сохраняются отдельно.</p><span>Таймер не меняет время аренды.</span></footer>
    </dialog>
  </>;
}
