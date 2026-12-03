import test from "node:test";
import assert from "node:assert/strict";
import { fixture, input, AT } from "./helpers.mjs";

test("guided matching enforces total budget, crew, amenities and actual available intervals", async (t) => {
  const f = await fixture(t);
  const query = "/api/locations/match?date=2026-09-26&duration=2&scene=portrait&crew=10&budget=35000";
  const first = await f.api(query);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get("cache-control"), "no-store");
  assert.deepEqual(first.data.locations.map((loc) => loc.id), ["loft"]);
  assert.equal(first.data.locations[0].total, 30000);
  assert.deepEqual(first.data.locations[0].matchedPreferences, ["Естественный свет", "Гримёрная", "Реквизит"]);
  assert.equal(first.data.checkedAt, new Date(AT).toISOString());
  await f.book(input());
  const after = (await f.api(query)).data.locations[0];
  assert.ok(!after.times.includes("09:00"));
  assert.ok(!after.times.includes("10:00"));
  assert.ok(after.times.includes("12:00"));
  f.setTime(AT + 2 * 3600000);
  assert.ok((await f.api(query)).data.locations[0].times.includes("09:00"));
  const amenityQuery = "/api/locations/match?date=2026-09-26&duration=2&scene=product&amenity=" + encodeURIComponent("Постоянный свет");
  assert.deepEqual((await f.api(amenityQuery)).data.locations.map((loc) => loc.id), ["cyclorama"]);
  assert.deepEqual((await f.api(query + "&amenity=" + encodeURIComponent("Постоянный свет"))).data.locations, []);
});

test("guided ranking explains actual amenities and excludes fully blocked studios without relaxing constraints", async (t) => {
  const f = await fixture(t);
  const query = "/api/locations/match?date=2026-09-26&duration=2&scene=product&crew=4";
  const first = (await f.api(query)).data;
  assert.equal(first.locations[0].id, "cyclorama");
  for (const loc of first.locations) {
    assert.ok(loc.matchedPreferences.every((name) => loc.amenities.includes(name)));
    const individual = (await f.api(`/api/locations/${loc.id}/availability?date=2026-09-26&duration=2`)).data;
    assert.deepEqual(loc.times, individual.slots.filter((slot) => slot.available).map((slot) => slot.time));
  }
  const cookie = await f.login();
  for (const [startTime, duration] of [["09:00", 8], ["17:00", 4]]) {
    assert.equal((await f.api("/api/admin/blocks", { method: "POST", cookie, body: { locationId: "cyclorama", date: "2026-09-26", startTime, duration, reason: "Тест расписания" } })).status, 201);
  }
  assert.ok(!(await f.api(query)).data.locations.some((loc) => loc.id === "cyclorama"));
  assert.deepEqual((await f.api(query + "&budget=1")).data.locations, []);
  assert.deepEqual((await f.api(query.replace("crew=4", "crew=25") + "&budget=20000")).data.locations, []);
});

test("guided matching rejects malformed or unsupported criteria", async (t) => {
  const f = await fixture(t);
  const base = "/api/locations/match?date=2026-09-26&scene=portrait";
  for (const suffix of ["&crew=0", "&crew=26", "&crew=1.5", "&budget=-1", "&budget=1e5", "&duration=9", "&amenity=unknown", "&amenity=Wi-Fi&amenity=Wi-Fi"]) {
    assert.equal((await f.api(base + suffix)).status, 400, suffix);
  }
  assert.equal((await f.api("/api/locations/match?date=2026-09-26&scene=unknown")).data.code, "INVALID_SCENE");
  assert.equal((await f.api("/api/locations/match?date=2026-02-30&scene=portrait")).data.code, "INVALID_DATE");
});
