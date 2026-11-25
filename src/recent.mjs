import { astanaDate } from "./lib.js";

const validId = (value) => typeof value === "string" && /^[a-z0-9-]{1,60}$/.test(value);
const inRange = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

export function normalizeRecent(value, today, lastDate) {
  const seen = Array.isArray(value?.seen) ? [...new Set(value.seen.filter(validId))].slice(0, 5) : [];
  const raw = value?.choice;
  let choice = null;
  if (raw && validId(raw.id) && typeof raw.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) && raw.date >= today && raw.date <= lastDate &&
      inRange(raw.duration, 1, 8) && typeof raw.time === "string" && /^(09|1\d|20):00$/.test(raw.time) && Number(raw.time.slice(0, 2)) + raw.duration <= 21) {
    const parsed = new Date(`${raw.date}T00:00:00Z`);
    if (Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === raw.date) choice = {
      id: raw.id, date: raw.date, duration: raw.duration, time: raw.time,
      ...(inRange(raw.crew, 1, 25) ? { crew: raw.crew } : {}),
      ...(inRange(raw.budget, 0, 9999999) ? { budget: raw.budget } : {}),
      ...(["portrait", "product", "lifestyle", "video"].includes(raw.scene) ? { scene: raw.scene } : {}),
    };
  }
  return { seen, choice };
}

export function recentChoicePath(choice) {
  const { id, ...params } = choice;
  return `/locations/${id}?${new URLSearchParams(params)}`;
}

export function readRecent() {
  try { return normalizeRecent(JSON.parse(localStorage.getItem("semka-recent-choice-v1")), astanaDate(), astanaDate(90)); }
  catch { return { seen: [], choice: null }; }
}

function writeRecent(value) {
  try {
    localStorage.setItem("semka-recent-choice-v1", JSON.stringify(value));
    window.dispatchEvent(new Event("semka-recent-changed"));
  } catch { /* Browsing and booking also work when storage is unavailable. */ }
}

export function rememberVisit(id) {
  if (!validId(id)) return;
  const previous = readRecent();
  writeRecent({ ...previous, seen: [id, ...previous.seen.filter((item) => item !== id)].slice(0, 5) });
}

export function rememberChoice(value) {
  const previous = readRecent();
  const normalized = normalizeRecent({ ...previous, choice: value }, astanaDate(), astanaDate(90));
  if (normalized.choice) writeRecent(normalized);
}

export function forgetChoice(id, expected) {
  const previous = readRecent();
  if (previous.choice?.id === id && (!expected || ["date", "time", "duration"].every((key) => previous.choice[key] === expected[key])))
    writeRecent({ ...previous, choice: null });
}
