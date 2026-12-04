import test from "node:test";
import assert from "node:assert/strict";
import { daySchedule, redistributePlan } from "../src/shoot-day.mjs";
import { createSession, sessionAction, stageElapsed, formatStopwatch } from "../src/onset-session.mjs";

test("proportional timing fits each rental exactly, retains the reserve and never mutates stage order or preparation", () => {
  const source = { start: "14:00", tasks: Array.from({ length: 12 }, (_, index) => ({ id: `stage-${index}`, title: `Этап ${index + 1}`, minutes: index % 2 ? 1 : 480 })), prepared: ["gear", "team"] };
  const original = structuredClone(source);
  for (let duration = 1; duration <= 8; duration++) for (const reserve of [0, 5, 10, 15, 30]) {
    const plan = redistributePlan(source, duration, reserve);
    const schedule = daySchedule(plan, duration);
    assert.equal(schedule.used, duration * 60 - reserve);
    assert.equal(schedule.remaining, reserve);
    assert.equal(schedule.overrun, 0);
    assert.deepEqual(plan.tasks.map((task) => task.id), source.tasks.map((task) => task.id));
    assert.ok(plan.tasks.every((task) => Number.isInteger(task.minutes) && task.minutes >= 1 && task.minutes <= 480));
    assert.equal(plan.start, source.start);
    assert.deepEqual(plan.prepared, source.prepared);
    assert.deepEqual(redistributePlan(plan, duration, reserve), plan, "A plan already fitting the chosen reserve must not change again");
  }
  assert.deepEqual(source, original);
});

test("rounding ties are stable, empty plans stay empty and timing cannot silently move rental start", () => {
  const source = { start: "20:00", tasks: ["a", "b", "c"].map((id) => ({ id, title: id, minutes: 1 })), prepared: [] };
  const fit = redistributePlan(source, 1, 10);
  assert.deepEqual(fit.tasks.map((task) => task.minutes), [17, 17, 16]);
  assert.equal(fit.start, "20:00");
  assert.equal(daySchedule(redistributePlan(source, 2, 10), 2).afterClosing, 60);
  assert.deepEqual(redistributePlan({ start: "10:00", tasks: [], prepared: [] }, 1).tasks, []);
  for (const [duration, reserve] of [[0, 10], [9, 10], [2, -1], [2, 31], [2, 2.5]]) assert.throws(() => redistributePlan(source, duration, reserve));
});

test("stage stopwatch counts actual elapsed time, excludes pauses and accounts for elapsed time between sparse refreshes", () => {
  const tasks = [{ id: "setup" }, { id: "shoot" }];
  let session = createSession(tasks);
  assert.equal(stageElapsed(session, "setup", 1000), 0);
  session = sessionAction(session, { type: "start", now: 0 }, tasks);
  assert.equal(stageElapsed(session, "setup", 1500), 1500);
  assert.equal(stageElapsed(session, "setup", 65000), 65000, "A delayed UI refresh must not lose time");
  session = sessionAction(session, { type: "pause", now: 2000 }, tasks);
  assert.equal(stageElapsed(session, "setup", 5000), 2000);
  session = sessionAction(session, { type: "start", now: 5000 }, tasks);
  assert.equal(stageElapsed(session, "setup", 7000), 4000);
  session = sessionAction(session, { type: "select", id: "shoot", now: 8000 }, tasks);
  assert.equal(session.startedAt, null);
  assert.equal(stageElapsed(session, "setup", 9000), 5000);
  assert.equal(stageElapsed(session, "shoot", 9000), 0);
});

test("stage completion is explicit and unique, selection does not start the next timer and reset clears only the session", () => {
  const tasks = [{ id: "a", minutes: 10 }, { id: "b", minutes: 20 }];
  let session = createSession(tasks);
  session = sessionAction(session, { type: "finish", now: 100 }, tasks);
  assert.equal(session.currentId, "b");
  assert.equal(session.startedAt, null);
  assert.equal(stageElapsed(session, "a", 200), 0, "Completing a stage must not invent a measured duration");
  session = sessionAction(session, { type: "finish", now: 200 }, tasks);
  assert.equal(session.currentId, null);
  assert.deepEqual(session.completed, ["a", "b"]);
  session = sessionAction(session, { type: "select", id: "a", now: 250 }, tasks);
  session = sessionAction(session, { type: "finish", now: 300 }, tasks);
  assert.deepEqual(session.completed, ["a", "b"]);
  assert.deepEqual(sessionAction(session, { type: "reset", now: 400 }, tasks), createSession(tasks));
  assert.deepEqual(sessionAction(session, { type: "select", id: "unknown", now: 500 }, tasks), session);
  assert.deepEqual(sessionAction(session, { type: "start", now: NaN }, tasks), session);
  assert.equal(sessionAction(createSession([]), { type: "start", now: 0 }, []).currentId, null);
});

test("stopwatch formatting retains hours and is stable at second and minute boundaries", () => {
  assert.equal(formatStopwatch(999), "00:00:00");
  assert.equal(formatStopwatch(61000), "00:01:01");
  assert.equal(formatStopwatch(3661000), "01:01:01");
  assert.equal(formatStopwatch(-1000), "00:00:00");
  assert.equal(formatStopwatch(NaN), "00:00:00");
});
