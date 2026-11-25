import test from "node:test";
import assert from "node:assert/strict";
import { fixture, input, AT } from "./helpers.mjs";

test("a private booking link withdraws pending holds once, frees inventory and preserves the event after restart", async (t) => {
  const f = await fixture(t);
  const booking = (await f.book()).data.booking;
  const path = `/api/bookings/${booking.publicToken}/cancel`;
  const results = await Promise.all(Array.from({ length: 6 }, () => f.api(path, { method: "POST", body: { confirm: true } })));
  for (const result of results) {
    assert.equal(result.status, 200);
    assert.equal(result.data.booking.status, "cancelled");
    assert.ok(!("phone" in result.data.booking));
    assert.ok(!("name" in result.data.booking));
  }
  const events = await f.app.db.prepare("SELECT * FROM audit WHERE entity_id=? AND action='pending→cancelled'").all(booking.id);
  assert.equal(events.length, 1);
  assert.match(events[0].detail, /клиентом/);
  await f.restart();
  assert.equal((await f.api(`/api/bookings/${booking.publicToken}`)).data.booking.status, "cancelled");
  assert.equal((await f.book()).status, 201);
});

test("withdrawal requires explicit confirmation and same-site origin, rejects unknown or confirmed bookings, and commits hold expiration", async (t) => {
  const f = await fixture(t);
  const booking = (await f.book()).data.booking;
  const path = `/api/bookings/${booking.publicToken}/cancel`;
  assert.equal((await f.api(path, { method: "POST", body: {} })).data.code, "CONFIRMATION_REQUIRED");
  assert.equal((await f.api(path, { method: "POST", body: { confirm: "true" } })).status, 400);
  assert.equal((await f.api(path, { method: "POST", body: { confirm: true }, headers: { Origin: "https://untrusted.example" } })).status, 403);
  assert.equal((await f.api(`/api/bookings/${"0".repeat(48)}/cancel`, { method: "POST", body: { confirm: true } })).status, 404);
  const cookie = await f.login();
  await f.api(`/api/admin/bookings/${booking.id}`, { method: "PATCH", cookie, body: { status: "confirmed" } });
  assert.equal((await f.api(path, { method: "POST", body: { confirm: true } })).data.code, "BOOKING_NOT_PENDING");
  assert.equal((await f.api(`/api/bookings/${booking.publicToken}`)).data.booking.status, "confirmed");
  const expiring = (await f.book(input({ locationId: "garden" }))).data.booking;
  f.setTime(AT + 2 * 3600000);
  assert.equal((await f.api(`/api/bookings/${expiring.publicToken}/cancel`, { method: "POST", body: { confirm: true } })).status, 409);
  assert.equal((await f.app.db.prepare("SELECT status FROM bookings WHERE id=?").get(expiring.id)).status, "expired");
  assert.equal((await f.app.db.prepare("SELECT COUNT(*) AS count FROM audit WHERE entity_id=? AND action='expired'").get(expiring.id)).count, 1);
});
