import { astanaDate, dateLabel, money } from "./lib.js";
import { normalizeDayPlan, daySchedule, preparationItems } from "./shoot-day.mjs";

export const PROJECTS_KEY = "semka-director-projects-v1";
export const LEGACY_BRIEF_KEY = "semka-shoot-brief-v1";
export const MAX_PROJECTS = 8;
export const MAX_PLAN_FILE = 128000;
export const moodLabels = { warm: "Тёплый свет", clean: "Чистый фон", urban: "Город и фактура", green: "Среди зелени" };
const spaces = { has: value => typeof value === 'string' && (['loft','cyclorama','rooftop','garden','hangar'].includes(value) || /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)) };
const projectId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const inRange = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const parse = (raw) => { try { return JSON.parse(raw); } catch { return null; } };
const realDate = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= "1000-01-01" && value <= "9998-12-31" && Number.isFinite(Date.parse(value + "T00:00:00Z")) && new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value;

export function normalizeBrief(value, defaultDate = astanaDate(1)) {
  const duration = inRange(value?.duration, 1, 8) ? value.duration : 2;
  const seen = new Set();
  const shots = Array.isArray(value?.shots) ? value.shots.filter((shot) => {
    if (!shot || typeof shot.id !== "string" || !shot.id || shot.id.length > 80 || seen.has(shot.id) || typeof shot.text !== "string" || !shot.text.trim()) return false;
    seen.add(shot.id); return true;
  }).slice(0, 24).map((shot) => ({ id: shot.id, text: shot.text.trim().slice(0, 140), done: shot.done === true })) : [];
  return {
    title: typeof value?.title === "string" ? value.title.slice(0, 80) : "",
    mood: Object.hasOwn(moodLabels, value?.mood) ? value.mood : "warm",
    date: realDate(value?.date) ? value.date : defaultDate,
    duration, crew: inRange(value?.crew, 1, 25) ? value.crew : 4,
    budget: inRange(value?.budget, 0, 9999999) ? value.budget : 0,
    locationId: spaces.has(value?.locationId) ? value.locationId : "",
    shots, dayPlan: normalizeDayPlan(value?.dayPlan, duration),
  };
}

export function linkedBrief(params, defaultDate = astanaDate(1)) {
  const brief = normalizeBrief(null, defaultDate);
  let linked = false;
  const set = (field, value) => { brief[field] = value; linked = true; };
  const date = params.get("date");
  if (realDate(date) && date >= astanaDate() && date <= astanaDate(90)) set("date", date);
  if (/^[1-8]$/.test(params.get("duration") || "")) { set("duration", Number(params.get("duration"))); brief.dayPlan = normalizeDayPlan(null, brief.duration); }
  if (/^(09|1\d|20):00$/.test(params.get("time") || "")) { brief.dayPlan.start = params.get("time"); linked = true; }
  if (/^(?:[1-9]|1\d|2[0-5])$/.test(params.get("crew") || "")) set("crew", Number(params.get("crew")));
  if (/^\d{1,7}$/.test(params.get("budget") || "")) set("budget", Number(params.get("budget")));
  if (spaces.has(params.get("location"))) set("locationId", params.get("location"));
  const sceneMoods = { portrait: "warm", product: "clean", lifestyle: "green", video: "urban" };
  if (Object.hasOwn(sceneMoods, params.get("scene"))) set("mood", sceneMoods[params.get("scene")]);
  return linked ? brief : null;
}

export function normalizeLibrary(raw, legacy, { defaultDate = astanaDate(1), idFactory = () => crypto.randomUUID() } = {}) {
  const saved = parse(raw);
  const seen = new Set();
  const projects = saved?.version === 1 && Array.isArray(saved.projects) ? saved.projects.filter((item) => {
    if (!item || !projectId.test(item.id) || seen.has(item.id) || !item.brief || typeof item.brief !== "object") return false;
    seen.add(item.id); return true;
  }).slice(0, MAX_PROJECTS).map((item) => ({ id: item.id, brief: normalizeBrief(item.brief, defaultDate) })) : [];
  if (!projects.length) projects.push({ id: idFactory(), brief: normalizeBrief(parse(legacy), defaultDate) });
  return { version: 1, activeId: projects.some((item) => item.id === saved?.activeId) ? saved.activeId : projects[0].id, projects };
}

export function addProject(library, brief, id = crypto.randomUUID()) {
  if (library.projects.length >= MAX_PROJECTS) throw new Error("В библиотеке уже 8 планов. Скачайте нужный план и освободите место, чтобы добавить новый.");
  const project = { id, brief: normalizeBrief(brief) };
  return { ...library, activeId: id, projects: [...library.projects, project] };
}

export function openLinkedProject(library, params, idFactory = () => crypto.randomUUID()) {
  const requested = library.projects.find((item) => item.id === params.get("project"));
  if (requested) return { library: { ...library, activeId: requested.id }, pending: null };
  const incoming = linkedBrief(params);
  if (!incoming) return { library, pending: null };
  const same = library.projects.find(({ brief }) => ["date", "duration", "crew", "budget", "mood", "locationId"].every((key) => brief[key] === incoming[key]) && brief.dayPlan.start === incoming.dayPlan.start);
  if (same) return { library: { ...library, activeId: same.id }, pending: null };
  if (library.projects.length >= MAX_PROJECTS) return { library, pending: incoming };
  return { library: addProject(library, incoming, idFactory()), pending: null };
}

export function exportPlan(brief) {
  return JSON.stringify({ format: "semka-shoot-plan", version: 1, brief: normalizeBrief(brief) }, null, 2);
}

export function importPlan(raw) {
  if (typeof raw !== "string" || new TextEncoder().encode(raw).length > MAX_PLAN_FILE) throw new Error("Размер файла плана — не больше 128 КБ.");
  const file = parse(raw);
  const brief = file?.brief;
  if (file?.format !== "semka-shoot-plan" || file.version !== 1 || !brief || typeof brief.title !== "string" || !realDate(brief.date) || !Object.hasOwn(moodLabels, brief.mood)
      || !inRange(brief.duration, 1, 8) || !inRange(brief.crew, 1, 25) || !inRange(brief.budget, 0, 9999999) || !Array.isArray(brief.shots) || !brief.dayPlan || !Array.isArray(brief.dayPlan.tasks))
    throw new Error("Не удалось прочитать план. Выберите JSON-файл, скачанный через «Сохранить план» в Режиссёрской.");
  return normalizeBrief(brief);
}

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
export function shootSheet(brief, location, generatedAt = new Date().toISOString()) {
  const clean = normalizeBrief(brief);
  const schedule = daySchedule(clean.dayPlan, clean.duration);
  const h = escapeHtml;
  const warnings = [
    ...(schedule.overrun ? [`План превышает аренду на ${schedule.overrun} мин.`] : []),
    ...(schedule.afterClosing ? ["План выходит за 21:00 — рабочее время студии."] : []),
    ...(location && clean.crew > location.capacity ? [`В команде ${clean.crew} человек; вместимость площадки — ${location.capacity}.`] : []),
    ...(location && clean.budget && location.price * clean.duration > clean.budget ? ["Стоимость аренды превышает бюджет плана."] : []),
  ];
  const date = new Date(generatedAt).toLocaleString("ru-RU", { timeZone: "Asia/Almaty", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>План съёмки — ${h(clean.title || "Съёмка.kz")}</title><style>
  *{box-sizing:border-box}body{margin:0;padding:35px 18px;background:#f4f0e7;color:#302c25;font-family:Arial,sans-serif}main{max-width:940px;margin:auto;padding:48px;background:#fffdf8;border:1px solid #dfd3c1;border-radius:14px}header{display:flex;justify-content:space-between;gap:20px;font-size:11px;letter-spacing:1.6px;color:#99583c}h1{font-size:48px;letter-spacing:-2px;line-height:1.08;margin:38px 0 15px;overflow-wrap:anywhere}h2{font-size:21px;letter-spacing:-.5px;margin:32px 0 15px}p{font-size:13px;line-height:1.8}.sub{color:#82735f}.facts{display:grid;grid-template-columns:repeat(3,1fr);gap:15px;background:#f4eddf;border:1px solid #dfd3c1;border-radius:9px;padding:22px;margin:25px 0}.facts small{display:block;font-size:10px;color:#82735f;margin-bottom:8px}.facts strong{font-size:17px;font-weight:500;overflow-wrap:anywhere}.warning{padding:15px;border:1px solid #e1c2a0;background:#f9ebd8;color:#915131;border-radius:7px;font-size:12px;line-height:1.8}table{width:100%;border-collapse:collapse;font-size:12px}th{text-align:left;padding:12px;background:#efefdf;color:#63704c;font-weight:500}td{padding:14px 12px;border-bottom:1px solid #e4daca;vertical-align:top;overflow-wrap:anywhere}td:first-child{width:145px;white-space:nowrap;color:#8b573a}td:last-child{width:70px;white-space:nowrap}.over{background:#fbefe2}.columns{display:grid;grid-template-columns:1fr 1fr;gap:30px}ul{list-style:none;padding:0;margin:0}li{display:flex;gap:9px;font-size:12px;line-height:1.7;padding:10px 0;border-bottom:1px solid #e4daca;overflow-wrap:anywhere;break-inside:avoid}li span{color:#738257}.muted{color:#8a7e6d}footer{border-top:1px solid #dfd3c1;margin-top:35px;padding-top:17px;font-size:10px;color:#8a7e6d;line-height:1.8}@media(max-width:650px){body{padding:12px}main{padding:24px}h1{font-size:34px}.facts{grid-template-columns:1fr 1fr;padding:16px}.columns{grid-template-columns:1fr;gap:0}header{flex-direction:column;gap:9px}table{font-size:11px}td,th{padding:10px 5px}td:first-child{width:118px}td:last-child{width:45px}}@media print{body{padding:0;background:white}main{border:0;padding:12px;max-width:none}h1{font-size:34px;margin-top:25px}h2{break-after:avoid}tr,.facts,.warning{break-inside:avoid}.columns{gap:20px}footer{margin-top:20px}}
  </style></head><body><main><header><b>СЪЁМКА.KZ</b><span>ПЛАН ДЛЯ КОМАНДЫ / UTC+5</span></header><h1>${h(clean.title || "План съёмки")}</h1><p class="sub">${h(dateLabel(clean.date))} · ${h(moodLabels[clean.mood])}</p><div class="facts"><div><small>Площадка плана</small><strong>${h(location?.name || "Ещё не выбрана")}</strong></div><div><small>Планируемая аренда</small><strong>${h(clean.dayPlan.start)} — ${h(schedule.end)}</strong></div><div><small>Команда</small><strong>${clean.crew} чел.</strong></div><div><small>Длительность</small><strong>${clean.duration} ч</strong></div><div><small>Стоимость аренды</small><strong>${location ? h(money(location.price * clean.duration)) : "Уточняется"}</strong></div><div><small>Бюджет аренды</small><strong>${clean.budget ? h(money(clean.budget)) : "Без ограничения"}</strong></div></div><p>Это план подготовки, он не подтверждает бронирование. Адрес, доступ, оборудование и оплату согласуйте со студией.</p>${warnings.length ? `<div class="warning">${warnings.map(h).join("<br>")}</div>` : ""}<h2>Тайминг съёмочного дня</h2>${schedule.rows.length ? `<table><thead><tr><th>Время Астаны</th><th>Этап</th><th>Минут</th></tr></thead><tbody>${schedule.rows.map((row) => `<tr class="${row.outsideRental ? "over" : ""}"><td>${h(row.from)} — ${h(row.through)}</td><td>${h(row.title)}</td><td>${row.minutes}</td></tr>`).join("")}</tbody></table>` : '<p class="muted">Этапы пока не добавлены.</p>'}<p class="sub">${schedule.overrun ? `Превышение аренды: ${schedule.overrun} мин.` : `Резерв: ${schedule.remaining} мин.`}</p><div class="columns"><section><h2>Шот-лист</h2>${clean.shots.length ? `<ul>${clean.shots.map((shot) => `<li><span>${shot.done ? "✓" : "□"}</span>${h(shot.text)}</li>`).join("")}</ul>` : '<p class="muted">Кадры пока не добавлены.</p>'}</section><section><h2>Подготовка</h2><ul>${preparationItems.map((item) => `<li><span>${clean.dayPlan.prepared.includes(item.id) ? "✓" : "□"}</span>${h(item.text)}</li>`).join("")}</ul></section></div><footer>Сформировано ${h(date)} по Астане. Это сохранённый снимок плана; изменения в браузере не обновляют файл.<br>Оплата и условия аренды согласуются с владельцем.</footer></main></body></html>`;
}

export function downloadFile(content, name, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a"); link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
