import React, { useEffect, useState } from "react";
import { astanaDate, dateLabel, locationImage, money } from "./lib";
import { ErrorBox, Icon, Link, Loading } from "./ui";
import ShootDay from "./ShootDay";
import { daySchedule, preparationItems } from "./shoot-day.mjs";
import DirectorLibrary from "./DirectorLibrary";
import DirectorSpace from "./DirectorSpace";
import { PROJECTS_KEY, LEGACY_BRIEF_KEY, linkedBrief, normalizeLibrary, openLinkedProject, shootSheet, downloadFile } from "./director-projects.mjs";
import "./director-workspace.css";

const MAX_SHOTS = 24;
const moods = {
  warm: { label: "Тёплый свет", image: "loft", locations: ["loft", "garden", "rooftop"], shots: ["Общий план пространства", "Портрет у окна", "Деталь в контровом свете"] },
  clean: { label: "Чистый фон", image: "cyclorama", locations: ["cyclorama", "loft"], shots: ["Ключевой кадр на чистом фоне", "Крупный план продукта", "Вертикальный кадр для соцсетей"] },
  urban: { label: "Город и фактура", image: "rooftop", locations: ["rooftop", "hangar", "loft"], shots: ["Общий план с городом или архитектурой", "Движение в кадре", "Крупный план фактуры"] },
  green: { label: "Среди зелени", image: "garden", locations: ["garden", "rooftop"], shots: ["Общий план среди растений", "Портрет в рассеянном свете", "Деталь переднего плана"] },
};

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value
    && value >= astanaDate() && value <= astanaDate(90);
}

function readWorkspace() {
  let raw = null, legacy = null;
  try { raw = localStorage.getItem(PROJECTS_KEY); legacy = localStorage.getItem(LEGACY_BRIEF_KEY); }
  catch { /* The library also works for this visit without storage. */ }
  const params = new URLSearchParams(window.location.search);
  const incoming = linkedBrief(params);
  const library = normalizeLibrary(raw, legacy || (!raw && incoming ? JSON.stringify(incoming) : null));
  return openLinkedProject(library, params);
}

function downloadBrief(brief, matches, space) {
  const schedule = daySchedule(brief.dayPlan, brief.duration);
  const lines = [
    brief.title.trim() || "План съёмки",
    `Стиль: ${moods[brief.mood].label}`,
    `Планируемая дата: ${dateLabel(brief.date)}`,
    `Длительность: ${brief.duration} ч · команда: ${brief.crew} чел.`,
    `Бюджет аренды: ${brief.budget ? money(brief.budget) : "без ограничения"}`,
    `Площадка плана: ${space?.name || "ещё не выбрана"}`,
    "", "Площадки для сравнения",
    ...matches.map((loc) => `- ${loc.name} · ${money(loc.price * brief.duration)} за ${brief.duration} ч`),
    ...(matches.length ? ["Проверьте свободные часы в планировщике перед заявкой."] : ["Под заданные условия нет площадок."]),
    "", "Шот-лист",
    ...brief.shots.map((shot) => `[${shot.done ? "x" : " "}] ${shot.text}`),
    "", "План съёмочного дня (не подтверждает бронирование)",
    `Планируемая аренда: ${brief.dayPlan.start} — ${schedule.end}`,
    ...schedule.rows.map((task) => `${task.from} — ${task.through} · ${task.title} · ${task.minutes} мин`),
    ...(schedule.overrun ? [`Внимание: план превышает аренду на ${schedule.overrun} мин.`] : [`Резерв: ${schedule.remaining} мин.`]),
    ...(schedule.afterClosing ? ["Внимание: выход за рабочее время студии (21:00)."] : []),
    "", "Подготовка",
    ...preparationItems.map((item) => `[${brief.dayPlan.prepared.includes(item.id) ? "x" : " "}] ${item.text}`),
  ];
  const url = URL.createObjectURL(new Blob(["\uFEFF", lines.join("\r\n")], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "semka-shoot-brief.txt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Director({ locations, error, retry }) {
  const [boot] = useState(readWorkspace);
  const [library, setLibrary] = useState(boot.library);
  const [pending, setPending] = useState(boot.pending);
  const [saveError, setSaveError] = useState(false);
  const active = library.projects.find((item) => item.id === library.activeId) || library.projects[0];
  const brief = active.brief;
  const space = locations.find((item) => item.id === brief.locationId);
  function setBrief(value) {
    setLibrary((previous) => ({ ...previous, projects: previous.projects.map((item) => item.id === previous.activeId ? { ...item, brief: typeof value === "function" ? value(item.brief) : value } : item) }));
  }
  const [shotText, setShotText] = useState("");
  const mood = moods[brief.mood];
  const matching = locations.filter((loc) => loc.capacity >= brief.crew && (!brief.budget || loc.price * brief.duration <= brief.budget));
  const matches = mood.locations.map((id) => matching.find((loc) => loc.id === id)).filter(Boolean);
  const alternatives = !matches.length ? [...matching].sort((a, b) => a.price - b.price).slice(0, 3) : [];
  const shortlist = matches.length ? matches : alternatives;
  const planner = "/planner?" + new URLSearchParams({ locations: shortlist.map((loc) => loc.id).join(","), date: brief.date, duration: brief.duration });
  const completed = brief.shots.filter((shot) => shot.done).length;
  const canCheckDate = validDate(brief.date);

  useEffect(() => {
    try { localStorage.setItem(PROJECTS_KEY, JSON.stringify(library)); setSaveError(false); }
    catch { setSaveError(true); }
    if (pending) return;
    const sceneByMood = { warm: "portrait", clean: "product", green: "lifestyle", urban: "video" };
    const params = new URLSearchParams({ project: active.id, date: brief.date, duration: brief.duration, crew: brief.crew, budget: brief.budget, time: brief.dayPlan.start, scene: sceneByMood[brief.mood], ...(brief.locationId ? { location: brief.locationId } : {}) });
    window.history.replaceState(window.history.state, "", "/director?" + params);
  }, [library, pending]);
  useEffect(() => { setShotText(""); }, [active.id]);

  function update(field, value) {
    setBrief((previous) => ({ ...previous, [field]: value }));
  }

  function addShots(labels) {
    const candidates = labels.map((text) => ({ id: crypto.randomUUID(), text, done: false }));
    setBrief((previous) => {
      const existing = new Set(previous.shots.map((shot) => shot.text));
      const added = candidates.filter(({ text }) => !existing.has(text)).slice(0, MAX_SHOTS - previous.shots.length);
      return { ...previous, shots: [...previous.shots, ...added] };
    });
  }

  return (
    <div className="director">
      <header className="director-hero">
        <img key={mood.image} src={`/images/${mood.image}.jpg`} alt="" />
        <div>
          <Link to="/#locations" className="director-back">← Каталог локаций</Link>
          <h1>Режиссёрская</h1>
          <p>Подберите место под идею и соберите шот-лист для команды.</p>
        </div>
      </header>
      <DirectorLibrary library={library} setLibrary={setLibrary} pending={pending} setPending={setPending} locations={locations} saveError={saveError} />
      <DirectorSpace brief={brief} locations={locations} update={update} />
      <div className="director-layout" key={`fields-${active.id}`}>
        <section className="director-panel" aria-labelledby="brief-title">
          <h2 id="brief-title">Параметры съёмки</h2>
          <label className="director-field">Название проекта
            <input value={brief.title} maxLength={80} onChange={(event) => update("title", event.target.value)} placeholder="Например, портретная серия" />
          </label>
          <fieldset className="director-mood">
            <legend>Визуальный стиль</legend>
            <div>
              {Object.entries(moods).map(([id, item]) => (
                <label key={id} className="mood-option">
                  <input type="radio" name="mood" value={id} checked={id === brief.mood} onChange={() => update("mood", id)} />
                  <img src={`/images/${item.image}.jpg`} alt="" loading="lazy" />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="director-fields">
            <label className="director-field">Дата съёмки
              <input type="date" defaultValue={brief.date} min={astanaDate()} max={astanaDate(90)} onChange={(event) => {
                if (validDate(event.target.value)) update("date", event.target.value);
              }} onBlur={(event) => { if (!validDate(event.target.value)) event.target.value = brief.date; }} />
            </label>
            <label className="director-field">Длительность
              <select value={brief.duration} onChange={(event) => update("duration", Number(event.target.value))}>
                {Array.from({ length: 8 }, (_, index) => index + 1).map((hours) => <option key={hours} value={hours}>{hours} ч</option>)}
              </select>
            </label>
            <label className="director-field">Участников
              <input type="number" inputMode="numeric" min={1} max={25} defaultValue={brief.crew} onChange={(event) => {
                const value = event.target.valueAsNumber;
                if (Number.isInteger(value) && value >= 1 && value <= 25) update("crew", value);
              }} onBlur={(event) => { event.target.value = brief.crew; }} />
            </label>
            <label className="director-field">Бюджет аренды, ₸
              <input type="number" inputMode="numeric" min={0} max={9999999} defaultValue={brief.budget || ""} placeholder="Без ограничения" onChange={(event) => {
                const value = event.target.value === "" ? 0 : event.target.valueAsNumber;
                if (Number.isInteger(value) && value >= 0 && value <= 9999999) update("budget", value);
              }} onBlur={(event) => { event.target.value = brief.budget || ""; }} />
            </label>
          </div>
          {!canCheckDate && <p className="director-space-warning" role="status">Дата этого плана вне ближайших 90 дней. План сохранён; для новой заявки выберите подходящую дату.</p>}
        </section>
        <section className="director-panel director-shotlist" aria-labelledby="shots-title">
          <div className="director-panel-heading"><h2 id="shots-title">Шот-лист</h2><span aria-live="polite">{completed} из {brief.shots.length} готово</span></div>
          {brief.shots.length > 0 && <progress aria-label="Снятые кадры" max={brief.shots.length} value={completed} />}
          <p>Отметьте снятые кадры. План сохраняется в этом браузере.</p>
          <button type="button" className="button director-template" disabled={brief.shots.length === MAX_SHOTS || mood.shots.every((text) => brief.shots.some((shot) => shot.text === text))} onClick={() => addShots(mood.shots)}><Icon name="spark" size={17} /> Добавить кадры для стиля</button>
          <ul>
            {brief.shots.map((shot) => (
              <li key={shot.id}>
                <label><input type="checkbox" checked={shot.done} onChange={(event) => update("shots", brief.shots.map((item) => item.id === shot.id ? { ...item, done: event.target.checked } : item))} /><span>{shot.text}</span></label>
                <button type="button" aria-label={`Удалить кадр «${shot.text}»`} onClick={() => update("shots", brief.shots.filter(({ id }) => id !== shot.id))}><Icon name="close" size={17} /></button>
              </li>
            ))}
          </ul>
          <form className="director-add" onSubmit={(event) => {
            event.preventDefault();
            const text = shotText.trim();
            if (!text) return;
            addShots([text]);
            setShotText("");
          }}>
            <input aria-label="Новый кадр" placeholder="Что ещё нужно снять?" value={shotText} maxLength={140} onChange={(event) => setShotText(event.target.value)} />
            <button type="submit" aria-label="Добавить кадр" disabled={!shotText.trim() || brief.shots.length === MAX_SHOTS}><Icon name="plus" /></button>
          </form>
          <div className="director-export-actions"><button type="button" className="button primary director-export" onClick={() => downloadFile(shootSheet(brief, space), `semka-call-sheet-${brief.date}.html`, "text/html;charset=utf-8")}><Icon name="download" size={18} /> Лист для команды</button><button type="button" className="text-link" onClick={() => downloadBrief(brief, shortlist, space)}>Скачать бриф TXT <Icon name="download" size={14} /></button><small>HTML открывается без интернета. Для печати откройте файл и нажмите Ctrl+P.</small></div>
        </section>
      </div>
      <ShootDay key={`day-${active.id}`} plan={brief.dayPlan} duration={brief.duration} projectTitle={brief.title} shots={brief.shots} toggleShot={(id) => update("shots", brief.shots.map((shot) => shot.id === id ? { ...shot, done: !shot.done } : shot))} update={(value) => update("dayPlan", value)} />
      <section className="director-results" aria-labelledby="recommendations-title">
        <div className="director-panel-heading"><h2 id="recommendations-title">Подборка площадок</h2>{shortlist.length > 0 && canCheckDate && <Link className="button primary" to={planner}>Проверить свободное время <Icon name="arrow" size={17} /></Link>}</div>
        {error ? <><ErrorBox>{error}</ErrorBox><button className="button" onClick={retry}>Повторить</button></> : !locations.length ? <Loading text="Загружаем площадки…" /> : (
          <>
            <p aria-live="polite">{matches.length ? `Подходят по стилю, вместимости и бюджету. Стоимость указана за ${brief.duration} ч.` : alternatives.length ? "Для выбранного стиля совпадений нет. Ниже площадки, подходящие по бюджету и вместимости." : "Площадок под эти условия нет. Измените бюджет, длительность или размер команды."}</p>
            <div className="director-result-grid">
              {shortlist.map((loc) => (
                <Link key={loc.id} className="director-result" to={canCheckDate ? `/locations/${loc.id}?` + new URLSearchParams({ date: brief.date, duration: brief.duration, time: brief.dayPlan.start, crew: brief.crew, budget: brief.budget }) : `/locations/${loc.id}`}>
                  <img src={locationImage(loc)} alt="" loading="lazy" />
                  <div><span>{loc.type} · до {loc.capacity} чел.</span><h3>{loc.name}</h3><strong>{money(loc.price * brief.duration)}</strong><Icon name="diagonal" size={19} /></div>
                </Link>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
