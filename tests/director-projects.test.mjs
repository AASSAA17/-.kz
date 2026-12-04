import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { normalizeBrief, normalizeLibrary, addProject, openLinkedProject, exportPlan, importPlan, shootSheet } from "../src/director-projects.mjs";
import { locations } from "../server/locations.mjs";
import { astanaDate } from "../src/lib.js";

test("legacy brief migrates with shots and exact timing; library bounds, deduplicates and strips unknown fields", () => {
  const ownerLocationId = randomUUID();
  assert.equal(normalizeBrief({ locationId: ownerLocationId }).locationId, ownerLocationId);
  assert.equal(normalizeBrief({ locationId: 'a'.repeat(48) }).locationId, '', 'A private booking token must not become a public location ID in an exported plan');
  const legacy = { title: "Старая история", date: "2026-01-03", duration: 3, locationId: "garden", phone: "private phone", shots: [{ id: "one", text: "Первый кадр", done: true }, { id: "one", text: "Дубликат" }], dayPlan: { start: "15:00", tasks: [{ id: "setup", title: "Свет", minutes: 30 }], prepared: ["gear"] } };
  const library = normalizeLibrary(null, JSON.stringify(legacy));
  assert.equal(library.projects.length, 1);
  assert.equal(library.projects[0].brief.title, legacy.title);
  assert.equal(library.projects[0].brief.date, legacy.date, "Past project dates must not silently move to tomorrow");
  assert.equal(library.projects[0].brief.dayPlan.start, "15:00");
  assert.equal(library.projects[0].brief.shots.length, 1);
  assert.deepEqual(library.projects[0].brief.dayPlan.prepared, ["gear"]);
  assert.ok(!JSON.stringify(library).includes("private phone"));
  const copies = Array.from({ length: 10 }, () => ({ id: randomUUID(), brief: legacy }));
  const bounded = normalizeLibrary(JSON.stringify({ version: 1, projects: [copies[0], copies[0], ...copies.slice(1)], activeId: "missing" }), null);
  assert.equal(bounded.projects.length, 8);
  assert.equal(new Set(bounded.projects.map((item) => item.id)).size, 8);
  assert.equal(bounded.activeId, bounded.projects[0].id);
  assert.equal(normalizeLibrary("broken JSON", "broken JSON").projects.length, 1);
});

test("location handoff creates a separate project, existing project URLs reload without duplication and a full library preserves incoming criteria", () => {
  const library = normalizeLibrary(null, JSON.stringify({ title: "Нельзя перезаписывать", duration: 4 }));
  const params = new URLSearchParams({ location: "garden", date: astanaDate(2), duration: "1", time: "18:00", crew: "6", budget: "20000" });
  const opened = openLinkedProject(library, params);
  assert.equal(opened.library.projects.length, 2);
  assert.equal(opened.library.projects[0].brief.title, "Нельзя перезаписывать");
  const project = opened.library.projects[1];
  assert.equal(project.brief.locationId, "garden");
  assert.equal(project.brief.dayPlan.start, "18:00");
  assert.equal(project.brief.dayPlan.tasks.reduce((sum, task) => sum + task.minutes, 0), 60);
  assert.equal(openLinkedProject(opened.library, params).library.projects.length, 2);
  const reload = openLinkedProject(opened.library, new URLSearchParams({ project: library.activeId, location: "rooftop" }));
  assert.equal(reload.library.activeId, library.activeId);
  assert.equal(reload.library.projects[0].brief.locationId, "");
  let full = library;
  while (full.projects.length < 8) full = addProject(full, { title: "Другой план" });
  const pending = openLinkedProject(full, params);
  assert.deepEqual(pending.library, full);
  assert.equal(pending.pending.locationId, "garden");
  assert.throws(() => addProject(full, null), /8 планов/);
});

test("portable files round-trip independent plans without booking credentials and reject malformed or oversized imports", () => {
  const brief = normalizeBrief({ title: "Клип", locationId: "hangar", duration: 3, date: astanaDate(1), shots: [{ id: "scene", text: "Общий план", done: false }], publicToken: "PRIVATE TOKEN", customerName: "PRIVATE CUSTOMER", phone: "PRIVATE PHONE" });
  const raw = exportPlan({ ...brief, publicToken: "PRIVATE TOKEN" });
  assert.deepEqual(importPlan(raw), brief);
  for (const secret of ["PRIVATE TOKEN", "PRIVATE CUSTOMER", "PRIVATE PHONE"]) assert.ok(!raw.includes(secret));
  for (const raw of ["invalid", "{}", JSON.stringify({ format: "semka-shoot-plan", version: 2, brief }), JSON.stringify({ format: "semka-shoot-plan", version: 1, brief: { ...brief, date: "2026-02-30" } }), "a".repeat(128001)]) assert.throws(() => importPlan(raw));
  const library = normalizeLibrary(null, JSON.stringify(brief));
  const copied = addProject(library, library.projects[0].brief);
  copied.projects[1].brief.shots[0].text = "Изменённая копия";
  assert.notEqual(copied.projects[0].brief.shots[0]?.text, "Изменённая копия");
});

test("team sheet escapes editable text, retains rental warnings and omits private booking fields", () => {
  const brief = normalizeBrief({ title: '<script>alert("x")</script>', locationId: "garden", date: astanaDate(1), duration: 1, crew: 20, budget: 1000, dayPlan: { start: "20:00", tasks: [{ id: "long", title: "<img src=x>", minutes: 180 }], prepared: [] }, shots: [{ id: "one", text: "<b>Кадр</b>", done: true }] });
  const html = shootSheet({ ...brief, publicToken: "PRIVATE TOKEN", phone: "PRIVATE PHONE" }, locations.find((loc) => loc.id === "garden"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;img src=x&gt;"));
  assert.ok(html.includes("Secret Garden"));
  assert.ok(html.includes("План превышает аренду на 120 мин."));
  assert.ok(html.includes("В команде 20 человек"));
  assert.ok(html.includes("не подтверждает бронирование"));
  for (const secret of ["PRIVATE TOKEN", "PRIVATE PHONE"]) assert.ok(!html.includes(secret));
});
