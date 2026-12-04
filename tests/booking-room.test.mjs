import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readPreparation, writePreparation, teamCard } from "../src/booking-room.mjs";

test("preparation stores only known check IDs, isolates bookings and bounds history", () => {
  const id = randomUUID(), other = randomUUID(), now = Date.now();
  let raw = writePreparation(null, id, ["address", "address", "equipment", "private value"], now);
  assert.deepEqual(readPreparation(raw, id, now), ["address", "equipment"]);
  assert.deepEqual(readPreparation(raw, other, now), []);
  raw = writePreparation(raw, id, [], now);
  assert.deepEqual(readPreparation(raw, id, now), []);
  raw = writePreparation(JSON.stringify({ [id]: { checks: ["team"], savedAt: now, phone: "private phone", publicToken: "secret" } }), other, ["timing"], now);
  assert.ok(!raw.includes("phone")); assert.ok(!raw.includes("secret"));
  assert.deepEqual(readPreparation(raw, id, now + 181 * 86400000), []);
  assert.deepEqual(readPreparation(raw, id, now - 1), []);
  assert.deepEqual(readPreparation("broken JSON", id), []);
  for (let index = 0; index < 25; index++) raw = writePreparation(raw, randomUUID(), ["terms"], now + index + 1);
  assert.equal(Object.keys(JSON.parse(raw)).length, 20);
  assert.deepEqual(JSON.parse(writePreparation(null, "invalid", ["address"], now)), {});
});

test("team card keeps status and Astana times, escapes HTML and never exports personal data or private links", () => {
  const booking = { id: randomUUID(), publicToken: "secret-public-token", name: "PRIVATE CUSTOMER", phone: "+77779998877", comment: "PRIVATE COMMENT", locationName: '<img src=x onerror="alert(1)">', date: "2026-09-26", startTime: "10:00", endTime: "12:00", duration: 2, totalPrice: 30000, status: "pending" };
  const card = teamCard(booking, "2026-09-25T06:00:00Z");
  for (const output of [card.text, card.html]) {
    assert.match(output, /Ожидает подтверждения/);
    assert.match(output, /не подтверждает бронирование/);
    assert.match(output, /UTC\+5/);
    assert.match(output, /момент скачивания/);
    for (const privateValue of [booking.publicToken, booking.name, booking.phone, booking.comment, booking.id]) assert.ok(!output.includes(privateValue));
  }
  assert.ok(card.html.includes("&lt;img")); assert.ok(!card.html.includes("<img"));
  assert.match(teamCard({ ...booking, status: "confirmed" }, "2026-09-25T06:00:00Z").html, /Время подтверждено студией/);
});
