import React, { useEffect, useState } from "react";
import { api, statusLabels } from "./lib";
import { ErrorBox, Icon, Loading } from "./ui";

function actionLabel(action) {
  const labels = { created: "Заявка создана", expired: "Удержание истекло", blocked: "Время закрыто", unblocked: "Время открыто" };
  if (labels[action]) return labels[action];
  const [from, through] = action.split("→");
  return statusLabels[from] && statusLabels[through] ? `${statusLabels[from]} → ${statusLabels[through]}` : "Изменение заявки";
}

export default function StudioAudit({ revision, onAuthError }) {
  const [response, setResponse] = useState(null);
  const [query, setQuery] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    api("/admin/audit", { signal: controller.signal }).then((data) => { if (!controller.signal.aborted) setResponse({ revision, data }); })
      .catch((error) => { if (!controller.signal.aborted) { if (error.status === 401) onAuthError(); else setResponse({ revision, error: error.message }); } });
    return () => controller.abort();
  }, [revision]);
  const current = response?.revision === revision ? response : null;
  if (!current) return <Loading text="Загружаем журнал изменений…" />;
  if (current.error) return <ErrorBox>{current.error}</ErrorBox>;
  const events = current.data.events.filter((event) => `${event.entityId} ${actionLabel(event.action)} ${event.detail}`.toLocaleLowerCase("ru").includes(query.trim().toLocaleLowerCase("ru")));
  return <div className="studio-audit"><div className="studio-audit-toolbar"><label className="search-field"><Icon name="search" size={18} /><input aria-label="Поиск по журналу" placeholder="Номер, действие или причина" value={query} maxLength={100} onChange={(e) => setQuery(e.target.value)} /></label><span>Последние {current.data.events.length} событий · максимум 200</span></div>{events.length ? <ol>{events.map((event, index) => <li key={`${event.entityId}:${event.createdAt}:${index}`}><span className="audit-mark"><Icon name={event.action === "blocked" ? "lock" : event.action === "unblocked" ? "calendar" : "clock"} size={17} /></span><div><strong>{actionLabel(event.action)}</strong><small>#{event.entityId}</small>{event.detail && <p>{event.detail}</p>}</div><time dateTime={event.createdAt}>{new Date(event.createdAt).toLocaleString("ru-RU", { timeZone: "Asia/Almaty", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</time></li>)}</ol> : <div className="empty"><Icon name="clock" size={30} /><h3>{query ? "Совпадений нет" : "Журнал пока пуст"}</h3><p>{query ? "Попробуйте другой номер или текст." : "Создание заявок, решения по ним и закрытие времени будут отражены здесь."}</p></div>}</div>;
}
