import test from "node:test";
import assert from "node:assert/strict";
import { fixture, input, AT } from "./helpers.mjs";

test("flexible matching finds the next free date and keeps required amenities and full-rental budget", async (t) => {
  const f = await fixture(t);
  const cookie = await f.login();
  for (const [startTime, duration] of [["09:00", 8], ["17:00", 4]]) {
    assert.equal((await f.api("/api/admin/blocks", { method: "POST", cookie, body: { locationId: "cyclorama", date: "2026-09-26", startTime, duration, reason: "Тест гибких дат" } })).status, 201);
  }
  const base = "/api/locations/match?scene=product&date=2026-09-26&duration=2&crew=10&budget=45000&amenity=" + encodeURIComponent("Постоянный свет");
  assert.deepEqual((await f.api(base)).data.locations, []);
  const result = await f.api(base + "&days=3&period=evening");
  assert.equal(result.status, 200);
  assert.deepEqual(result.data.days, ["2026-09-26", "2026-09-27", "2026-09-28"]);
  assert.deepEqual(result.data.locations.map((loc) => loc.id), ["cyclorama"]);
  const loc = result.data.locations[0];
  assert.equal(loc.date, "2026-09-27");
  assert.equal(loc.total, 40000);
  assert.deepEqual(loc.times, ["17:00", "18:00", "19:00"]);
  assert.deepEqual(loc.availability.map((day) => day.date), ["2026-09-27", "2026-09-28"]);
  assert.ok(loc.availability.every((day) => day.times.every((time) => time >= "17:00" && time < "21:00")));
  assert.deepEqual((await f.api(base.replace("budget=45000", "budget=35000") + "&days=7")).data.locations, []);
});

test("flexible matching bounds the 90-day horizon and rejects invalid spans or start periods", async (t) => {
  const f = await fixture(t);
  const base = "/api/locations/match?scene=portrait&date=2026-09-26";
  for (const value of ["0", "8", "2.5", "-1", "1e1"]) assert.equal((await f.api(base + "&days=" + value)).status, 400);
  assert.equal((await f.api(base + "&period=night")).data.code, "INVALID_PERIOD");
  const boundary = (await f.api("/api/locations/match?scene=portrait&date=2026-12-23&days=7&period=morning")).data;
  assert.deepEqual(boundary.days, ["2026-12-23", "2026-12-24"]);
  assert.ok(boundary.locations.every((loc) => loc.availability.every((day) => day.times.every((time) => time >= "09:00" && time < "12:00"))));
});

test("flexible results exclude current past starts even after hold expiration", async (t) => {
  const f = await fixture(t);
  await f.book(input({ date: "2026-09-25", startTime: "11:00", duration: 2 }));
  const query = "/api/locations/match?scene=portrait&date=2026-09-25&duration=1&days=3&period=morning&crew=10&budget=15000";
  const first = (await f.api(query)).data.locations[0];
  assert.equal(first.id, "loft");
  assert.equal(first.date, "2026-09-26");
  assert.ok(first.availability.every((day) => day.times.every((time) => Date.parse(`${day.date}T${time}:00+05:00`) > AT)));
  f.setTime(AT + 2 * 3600000);
  assert.equal((await f.api(query)).data.locations[0].date, "2026-09-26");
});
