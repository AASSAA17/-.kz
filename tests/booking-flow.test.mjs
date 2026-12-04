import test from "node:test";
import assert from "node:assert/strict";
import { validateContact, displayPhone, nearbyTimes, validBookingDate, moveBookingDate } from "../src/booking-flow.mjs";

test("contact review trims fields, normalizes Kazakhstan phone numbers and reports accessible field errors", () => {
  assert.deepEqual(validateContact({ name: "  Арсен  ", phone: "8 (700) 123-45-67", comment: "  Портрет  " }), {
    valid: true, errors: {}, values: { name: "Арсен", phone: "+77001234567", comment: "Портрет" },
  });
  assert.equal(displayPhone("+77001234567"), "+7 700 123 45 67");
  assert.equal(displayPhone("123"), "123");
  const invalid = validateContact({ name: "  А ", phone: "+44 700 123 4567", comment: "bad\x01comment" });
  assert.equal(invalid.valid, false);
  assert.deepEqual(Object.keys(invalid.errors), ["name", "phone", "comment"]);
  for (const phone of ["7001234567", "+7abc7001234567", "++77001234567", "+770012345678", "7".repeat(26)])
    assert.ok(validateContact({ name: "Адильжан", phone }).errors.phone);
  assert.ok(validateContact({ name: "А".repeat(81), phone: "+77001234567", comment: "a".repeat(1001) }).errors.comment);
});

test("nearby suggestions prefer the same day and closest start, exclude the selected slot, stale starts and invalid durations", () => {
  const now = Date.parse("2026-11-25T10:30:00+05:00");
  const schedule = [
    { date: "2026-11-25", times: ["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "14:00", "21:00", "19:30"] },
    { date: "2026-11-26", times: ["12:00", "11:00"] },
    { date: "invalid", times: ["12:00"] },
  ];
  assert.deepEqual(nearbyTimes(schedule, { date: "2026-11-25", time: "12:00" }, 2, now), [
    { date: "2026-11-25", time: "11:00", end: "13:00" },
    { date: "2026-11-25", time: "13:00", end: "15:00" },
    { date: "2026-11-25", time: "14:00", end: "16:00" },
  ]);
  const later = nearbyTimes(schedule, { date: "2026-11-26", time: "11:00" }, 8, now);
  assert.deepEqual(later, [{ date: "2026-11-26", time: "12:00", end: "20:00" }]);
  assert.deepEqual(nearbyTimes(schedule, { date: "invalid", time: "12:00" }, 2, now), []);
  assert.deepEqual(nearbyTimes(schedule, { date: "2026-11-25", time: "12:00" }, 9, now), []);
});

test("booking calendar handles month/year boundaries and validates the booking horizon", () => {
  assert.equal(moveBookingDate("2026-12-29", 7), "2027-01-05");
  assert.equal(moveBookingDate("2026-12-01", -7), "2026-11-24");
  for (const date of ["2026-02-30", "2026-12-32", "2025-12-31", "2027-01-01", ""]) assert.equal(validBookingDate(date, "2026-01-01", "2026-12-31"), false);
  assert.equal(validBookingDate("2026-12-31", "2026-01-01", "2026-12-31"), true);
});
