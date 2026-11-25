import React, { useRef, useState } from "react";
import { dateLabel } from "./lib";
import { ErrorBox, Icon } from "./ui";
import { MAX_PROJECTS, MAX_PLAN_FILE, addProject, exportPlan, importPlan, downloadFile } from "./director-projects.mjs";

export default function DirectorLibrary({ library, setLibrary, pending, setPending, locations, saveError }) {
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [removed, setRemoved] = useState(null);
  const [importing, setImporting] = useState(false);
  const fileInput = useRef(null);
  const current = library.projects.find((item) => item.id === library.activeId);
  const full = library.projects.length >= MAX_PROJECTS;
  function create(brief, message) {
    setError("");
    if (full) { setError("В библиотеке уже 8 планов. Сохраните нужный план в файл и освободите место."); return; }
    setLibrary((previous) => addProject(previous, brief));
    setNotice(message);
  }
  function remove() {
    if (library.projects.length <= 1) return;
    const index = library.projects.findIndex((item) => item.id === library.activeId);
    setRemoved({ project: current, index });
    setLibrary((previous) => {
      const projects = previous.projects.filter((item) => item.id !== current.id);
      return { ...previous, projects, activeId: projects[Math.min(index, projects.length - 1)].id };
    });
    setNotice("План убран из библиотеки. Последнее удаление можно отменить кнопкой «Вернуть план» до обновления страницы.");
  }
  function undo() {
    if (!removed || full) return;
    setLibrary((previous) => {
      const projects = [...previous.projects]; projects.splice(removed.index, 0, removed.project);
      return { ...previous, projects, activeId: removed.project.id };
    });
    setRemoved(null); setNotice("План восстановлен.");
  }
  async function openFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError(""); setNotice(""); setImporting(true);
    try {
      if (full) throw new Error("Сначала освободите место: в библиотеке можно хранить до 8 планов.");
      if (file.size > MAX_PLAN_FILE) throw new Error("Выберите файл плана размером до 128 КБ.");
      const brief = importPlan(await file.text());
      setLibrary((previous) => addProject(previous, brief));
      setNotice("План открыт отдельной копией. Остальные проекты сохранены.");
    } catch (error) { setError(error.message); }
    finally { setImporting(false); event.target.value = ""; }
  }
  return <section className="director-library" aria-labelledby="library-title">
    <div className="director-library-heading"><div><span className="eyebrow">ВАШЕ ТВОРЧЕСКОЕ ПРОСТРАНСТВО</span><h2 id="library-title">Каждой истории — свой план.</h2><p>{saveError ? "Браузер не разрешил сохранение. Скачайте план в файл, чтобы сохранить изменения." : "До 8 проектов на этом устройстве. Кадры, тайминг и подготовка сохраняются отдельно."}</p></div><span className={`director-storage ${saveError ? "warning" : ""}`}><Icon name={saveError ? "download" : "check"} size={14} />{saveError ? "Сохраните в файл" : "Сохранено на устройстве"}</span></div>
    <div className="director-projects" aria-label="Ваши планы съёмок">{library.projects.map((project, index) => {
      const loc = locations.find((item) => item.id === project.brief.locationId);
      return <button type="button" key={project.id} disabled={importing} aria-pressed={project.id === library.activeId} onClick={() => { setLibrary((previous) => ({ ...previous, activeId: project.id })); setNotice(""); setError(""); }}><span className="director-project-number">{String(index + 1).padStart(2, "0")}<Icon name={project.id === library.activeId ? "check" : "camera"} size={15} /></span><strong>{project.brief.title.trim() || "Без названия"}</strong><small>{dateLabel(project.brief.date)} · {project.brief.duration} ч</small><span className="director-project-place">{loc?.name || "Площадка не выбрана"}</span></button>;
    })}</div>
    <div className="director-library-tools"><div><button className="button" disabled={full || importing} onClick={() => create(null, "Новый план создан. Дайте ему название и выберите условия.")}><Icon name="plus" size={15} /> Новый план</button><button className="button" disabled={full || importing} onClick={() => create({ ...current.brief, title: `${current.brief.title.trim() || "План"} — копия` }, "Создана независимая копия плана.")}><Icon name="compare" size={15} /> Копия</button></div><div><button className="text-link" disabled={importing} onClick={() => downloadFile(exportPlan(current.brief), `semka-plan-${current.brief.date}.json`, "application/json;charset=utf-8")}><Icon name="download" size={15} /> Сохранить план</button><button className="text-link" disabled={full || importing} onClick={() => fileInput.current?.click()}><Icon name="share" size={15} />{importing ? "Открываем…" : "Открыть план"}</button><input ref={fileInput} hidden type="file" accept=".json,application/json" aria-label="Файл плана съёмки" onChange={openFile} /><button className="director-remove" disabled={library.projects.length <= 1 || importing} onClick={remove}>Убрать план</button></div></div>
    <div className="director-library-footnote"><span>{library.projects.length}/{MAX_PROJECTS} планов · перенос между устройствами через JSON-файл</span>{removed && <button className="text-link" disabled={full || importing} onClick={undo}>Вернуть план <Icon name="left" size={13} /></button>}</div>
    {pending && <div className="director-incoming"><p>Параметры выбранной площадки готовы для нового плана. Освободите место в библиотеке, чтобы сохранить их отдельно.</p><button className="button" disabled={full || importing} onClick={() => { create(pending, "Создан план для выбранной площадки."); setPending(null); }}>Создать по выбранной площадке</button><button className="text-link" onClick={() => setPending(null)}>Закрыть</button></div>}
    <ErrorBox>{error}</ErrorBox>{notice && <p className="director-library-notice" role="status">{notice}</p>}
  </section>;
}
