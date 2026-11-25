import test from "node:test";
import assert from "node:assert/strict";
import { comparisonIds, comparisonSettings, compareLocations } from "../src/comparison.mjs";
import { locations } from "../server/locations.mjs";

test("comparison links deduplicate IDs, cap selection and reject malformed settings", () => {
  assert.deepEqual(comparisonIds("loft,loft,<script>,garden,hangar,rooftop"), ["loft", "garden", "hangar"]);
  assert.deepEqual(comparisonIds({ bad: true }), []);
  assert.deepEqual(comparisonSettings("?duration=2.5&crew=26&budget=-1&date=2027-02-30", "2027-02-01", "2027-05-02"), { date: "", duration: 2, crew: 4, budget: 0 });
  assert.deepEqual(comparisonSettings("?duration=8&crew=25&budget=35000&date=2026-12-01", "2026-11-25", "2027-02-23"), { date: "2026-12-01", duration: 8, crew: 25, budget: 35000 });
  assert.equal(comparisonSettings("?date=2026-11-24", "2026-11-25", "2027-02-23").date, "");
});

test("comparison selects lowest rental price only among locations meeting crew and total budget", () => {
  const items = compareLocations(locations, { duration: 2, crew: 10, budget: 35000 });
  assert.deepEqual(items.filter((item) => item.bestPrice).map((item) => item.id), ["loft"]);
  const garden = items.find((item) => item.id === "garden");
  assert.equal(garden.total, 24000);
  assert.equal(garden.fitsCrew, false);
  assert.equal(items.find((item) => item.id === "cyclorama").fitsBudget, false);
  assert.equal(compareLocations(locations, { duration: 8, crew: 25, budget: 10000 }).some((item) => item.bestPrice), false);
});

test("comparison rounds the per-person estimate up and supports ties without changing catalog data", () => {
  const source = [{ id: "one", price: 100, capacity: 8 }, { id: "two", price: 100, capacity: 8 }];
  const result = compareLocations(source, { duration: 2, crew: 3, budget: 0 });
  assert.equal(result[0].perPerson, 67);
  assert.equal(result.every((item) => item.bestPrice), true);
  assert.equal("total" in source[0], false);
  assert.deepEqual(compareLocations([], { duration: 2, crew: 3, budget: 0 }), []);
});
