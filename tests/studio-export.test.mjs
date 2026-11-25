import test from "node:test";
import assert from "node:assert/strict";
import { bookingsCsv, csvCell } from "../src/studio-export.mjs";

test("booking CSV quotes delimiter and newline content and neutralizes spreadsheet formula cells", () => {
  assert.equal(csvCell('Loft; "01"'), '"Loft; ""01"""');
  for (const value of ["=HYPERLINK(1)", "  +1", "-2", "@SUM(1)", "\t=1"]) assert.ok(csvCell(value).startsWith('"\''));
  const csv = bookingsCsv([{ id: "abc", date: "2026-11-26", locationName: 'Зал; "Свет"', startTime: "10:00", endTime: "12:00", duration: 2, status: "confirmed", totalPrice: 30000, name: "Private Name", phone: "Private Phone", publicToken: "Private Token", comment: "Private Comment" }]);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes('"Зал; ""Свет"""'));
  assert.ok(csv.includes('"Подтверждена"'));
  assert.equal(csv.split("\r\n").length, 2);
  assert.ok(!csv.includes("Private"));
  assert.equal(bookingsCsv([]).split("\r\n").length, 1);
});
