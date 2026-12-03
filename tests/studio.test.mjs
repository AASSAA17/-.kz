import test from "node:test";
import assert from "node:assert/strict";
import { fixture, input, AT } from "./helpers.mjs";
import { locations } from "../server/locations.mjs";
import { buildStudioOverview, studioDays } from "../server/studio-overview.mjs";

test("studio overview protects access and accounts for confirmed bookings, holds and maintenance separately", async (t) => {
  const f = await fixture(t);
  const path = "/api/admin/overview?date=2026-09-26";
  assert.equal((await f.api(path)).status, 401);
  const cookie = await f.login();
  const confirmed = (await f.book()).data.booking;
  await f.api(`/api/admin/bookings/${confirmed.id}`, { method: "PATCH", cookie, body: { status: "confirmed" } });
  await f.book(input({ locationId: "garden", startTime: "14:00", duration: 1 }));
  await f.api("/api/admin/blocks", { method: "POST", cookie, body: { locationId: "loft", date: "2026-09-26", startTime: "15:00", duration: 2, reason: "Обслуживание" } });
  const result = await f.api(path, { cookie });
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("cache-control"), "no-store");
  assert.equal(result.data.days.length, 7);
  assert.deepEqual(result.data.metrics, { capacityHours: locations.length * 84, confirmedHours: 2, pendingHours: 1, blockedHours: 2, freeHours: locations.length * 84 - 5, elapsedFreeHours: 0, confirmedValue: 30000, occupancy: Math.round(3 / (locations.length * 84 - 2) * 1000) / 10 });
  const slots = result.data.locations.find((loc) => loc.id === "loft").schedule[0].slots;
  assert.equal(slots.find((slot) => slot.time === "10:00").state, "confirmed");
  assert.equal(slots.find((slot) => slot.time === "11:00").entityId, confirmed.id);
  assert.equal(slots.find((slot) => slot.time === "12:00").state, "free");
  assert.equal(slots.find((slot) => slot.time === "15:00").state, "blocked");
  assert.equal(result.data.upcoming[0].id, confirmed.id);
  for (const forbidden of ["Тестовый клиент", "+77771234567", confirmed.publicToken]) assert.ok(!JSON.stringify(result.data).includes(forbidden));
  f.setTime(AT + 2 * 3600000);
  const expired = (await f.api(path, { cookie })).data;
  assert.equal(expired.metrics.pendingHours, 0);
  assert.equal(expired.metrics.freeHours, locations.length * 84 - 4);
  assert.equal(expired.metrics.confirmedValue, 30000);
});

test("studio overview separates elapsed open hours, excludes cancelled bookings and validates historical dates", async (t) => {
  const f = await fixture(t);
  const cookie = await f.login();
  const booked = (await f.book()).data.booking;
  await f.api(`/api/admin/bookings/${booked.id}`, { method: "PATCH", cookie, body: { status: "rejected", reason: "Тест" } });
  const result = (await f.api("/api/admin/overview?date=2026-09-25", { cookie })).data;
  assert.equal(result.metrics.elapsedFreeHours, locations.length * 2);
  assert.equal(result.metrics.freeHours, locations.length * 82);
  assert.equal(result.metrics.pendingHours, 0);
  assert.equal(result.metrics.occupancy, 0);
  assert.deepEqual(result.upcoming, []);
  const historical = await f.api("/api/admin/overview?date=2026-01-01", { cookie });
  assert.equal(historical.status, 200);
  assert.equal(historical.data.metrics.elapsedFreeHours, locations.length * 84);
  assert.equal(historical.data.metrics.freeHours, 0);
  for (const date of ["2026-02-30", "2026-13-01", "invalid", "9999-12-31"]) assert.equal((await f.api(`/api/admin/overview?date=${date}`, { cookie })).status, 400);
});

test("a fully closed period has no rentable capacity and its occupancy stays undefined", () => {
  const days = studioDays("2026-12-29");
  assert.deepEqual(days, ["2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03", "2027-01-04"]);
  const records = days.map((date, index) => ({ id: `block-${index}`, kind: "block", location_id: "loft", date, start_time: "09:00", end_time: "21:00" }));
  const overview = buildStudioOverview({ catalog: [{ id: "loft", name: "Loft 01" }], days, records, now: AT });
  assert.equal(overview.metrics.capacityHours, 84);
  assert.equal(overview.metrics.blockedHours, 84);
  assert.equal(overview.metrics.occupancy, null);
  assert.equal(overview.metrics.freeHours, 0);
  assert.deepEqual(overview.upcoming, []);
});
