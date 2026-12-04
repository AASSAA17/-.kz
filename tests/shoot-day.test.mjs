import test from "node:test";
import assert from "node:assert/strict";
import { defaultDayPlan, normalizeDayPlan, daySchedule } from "../src/shoot-day.mjs";

test("shoot day defaults fit every supported rental duration and reserve no invented time", () => {
  for (let duration = 1; duration <= 8; duration++) {
    const schedule = daySchedule(defaultDayPlan(duration), duration);
    assert.equal(schedule.used, duration * 60);
    assert.equal(schedule.overrun, 0);
    assert.equal(schedule.remaining, 0);
    assert.equal(schedule.afterClosing, 0);
  }
});

test("shoot day detects rental overruns, closing-time conflicts and day rollover", () => {
  const plan = { start: "20:00", tasks: [{ id: "one", title: "Длинный этап", minutes: 300 }] };
  const schedule = daySchedule(plan, 1);
  assert.equal(schedule.overrun, 240);
  assert.equal(schedule.afterClosing, 240);
  assert.equal(schedule.rows[0].from, "20:00");
  assert.equal(schedule.rows[0].through, "01:00 (+1 д.)");
  assert.equal(schedule.rows[0].outsideRental, true);
  assert.equal(daySchedule({ start: "10:00", tasks: [] }, 2).remaining, 120);
});

test("stored shoot plans validate fields, remove duplicate IDs and preserve intentionally empty plans", () => {
  const clean = normalizeDayPlan({ start: "99:00", prepared: ["gear", "gear", "unknown"], tasks: [
    { id: "one", title: "  Свет  ", minutes: 20 }, { id: "one", title: "Дубликат", minutes: 30 },
    { id: "two", title: "Неверная длительность", minutes: -10 }, { id: "three", title: "Дробная", minutes: 1.5 },
  ] });
  assert.equal(clean.start, "10:00");
  assert.deepEqual(clean.prepared, ["gear"]);
  assert.deepEqual(clean.tasks, [{ id: "one", title: "Свет", minutes: 20 }]);
  assert.deepEqual(normalizeDayPlan({ tasks: [] }).tasks, []);
  assert.deepEqual(normalizeDayPlan(null, 1), defaultDayPlan(1));
});
