import test from "node:test";
import assert from "node:assert/strict";
import { normalizeRecent, recentChoicePath } from "../src/recent.mjs";

const today = "2026-11-25";
const last = "2027-02-23";
const choice = { id: "loft", date: "2026-11-28", time: "10:00", duration: 2, crew: 4, budget: 35000, scene: "portrait" };

test("recent choice keeps only selection fields and caps deduplicated visited IDs", () => {
  const normalized = normalizeRecent({ seen: ["loft", "loft", "../private", "garden", "hangar", "cyclorama", "rooftop", "extra"], choice: { ...choice, name: "Private", phone: "+77770000000", consent: true, token: "private" } }, today, last);
  assert.deepEqual(normalized.seen, ["loft", "garden", "hangar", "cyclorama", "rooftop"]);
  assert.deepEqual(normalized.choice, choice);
  const path = recentChoicePath(normalized.choice);
  assert.ok(path.includes("date=2026-11-28"));
  assert.ok(path.includes("time=10%3A00"));
  assert.ok(!path.includes("phone"));
  assert.ok(!path.includes("token"));
});

test("recent choice rejects expired, impossible and out-of-hours selections", () => {
  for (const override of [{ date: "2026-11-24" }, { date: "2027-02-24" }, { date: "2026-11-31" }, { duration: 0 }, { duration: 2.5 }, { time: "20:00", duration: 2 }, { time: "08:00" }, { id: "<script>" }]) {
    assert.equal(normalizeRecent({ choice: { ...choice, ...override } }, today, last).choice, null);
  }
  assert.deepEqual(normalizeRecent(null, today, last), { seen: [], choice: null });
  assert.equal(normalizeRecent({ choice: { ...choice, time: "20:00", duration: 1 } }, today, last).choice.time, "20:00");
});
