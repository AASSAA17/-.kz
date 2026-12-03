import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { addBusinessHours } from "../server/app.mjs";
import { locations } from "../server/locations.mjs";
import { AT, PASSWORD, input, fixture } from "./helpers.mjs";

test("catalog search matches per-location availability and excludes expired holds", async (t) => {
  const f = await fixture(t);
  const date = "2026-09-26";
  const query = "?date=" + date + "&duration=2";
  assert.equal((await f.book(input({ date }))).status, 201);
  const cookie = await f.login();
  const block = await f.api("/api/admin/blocks", {
    method: "POST", cookie,
    body: { locationId: "garden", date, startTime: "12:00", duration: 1, reason: "Тест" },
  });
  assert.equal(block.status, 201);
  const catalog = () => f.api("/api/locations/availability" + query);
  const first = await catalog();
  assert.equal(first.status, 200);
  assert.equal(first.data.locations.length, locations.length);
  for (const { id, times } of first.data.locations) {
    const detail = await f.api("/api/locations/" + id + "/availability" + query);
    assert.deepEqual(times, detail.data.slots.filter((slot) => slot.available).map((slot) => slot.time));
  }
  assert.ok(!first.data.locations.find(({ id }) => id === "loft").times.includes("09:00"));
  assert.ok(!first.data.locations.find(({ id }) => id === "garden").times.includes("11:00"));
  f.setTime(AT + 2 * 3600000);
  const later = (await catalog()).data.locations;
  assert.ok(later.find(({ id }) => id === "loft").times.includes("09:00"));
  assert.ok(!later.find(({ id }) => id === "garden").times.includes("11:00"));
  assert.equal((await f.api("/api/locations/availability?date=2026-02-30")).data.code, "INVALID_DATE");
  assert.equal((await f.api("/api/locations/availability?date=" + date + "&duration=9")).data.code, "INVALID_DURATION");
});

test("weekly planner groups free slots by location and day and prices the full session", async (t) => {
  const f = await fixture(t);
  const date = "2026-09-26";
  const nextDay = "2026-09-27";
  const path = `/api/locations/week?date=${date}&duration=2&locations=garden,loft`;
  assert.equal((await f.book(input({ date }))).status, 201);
  const cookie = await f.login();
  assert.equal((await f.api("/api/admin/blocks", {
    method: "POST", cookie,
    body: { locationId: "garden", date: nextDay, startTime: "10:00", duration: 1, reason: "Тест" },
  })).status, 201);

  const first = await f.api(path);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get("cache-control"), "no-store");
  assert.equal(first.data.days.length, 7);
  assert.equal(first.data.days[0], date);
  assert.equal(first.data.days.at(-1), "2026-10-02");
  const [garden, loft] = first.data.locations;
  assert.deepEqual([garden.id, garden.total, loft.id, loft.total], ["garden", 24000, "loft", 30000]);
  assert.ok(garden.schedule[0].times.includes("09:00"));
  assert.equal(garden.schedule[1].date, nextDay);
  assert.ok(!garden.schedule[1].times.includes("09:00"));
  assert.ok(!loft.schedule[0].times.includes("09:00"));
  assert.ok(loft.schedule[1].times.includes("09:00"));

  f.setTime(AT + 2 * 3600000);
  assert.ok((await f.api(path)).data.locations[1].schedule[0].times.includes("09:00"));
  const boundary = await f.api("/api/locations/week?date=2026-12-24&locations=loft");
  assert.equal(boundary.status, 200);
  assert.deepEqual(boundary.data.days, ["2026-12-24"]);
  for (const ids of ["", "loft,loft", "unknown", "loft,garden,hangar,cyclorama"]) {
    const invalid = await f.api(`/api/locations/week?date=${date}&locations=${ids}`);
    assert.equal(invalid.status, 400);
    assert.equal(invalid.data.code, "INVALID_LOCATIONS");
  }
});

test("only confirmed public bookings export a private-data-free calendar with UTC times", async (t) => {
  const f = await fixture(t);
  const { id, publicToken } = (await f.book(input())).data.booking;
  const path = "/api/bookings/" + publicToken + "/calendar.ics";
  assert.equal((await f.api(path)).status, 409);
  assert.equal((await f.api("/api/bookings/" + "0".repeat(48) + "/calendar.ics")).status, 404);
  const cookie = await f.login();
  const update = (body) => f.api("/api/admin/bookings/" + id, { method: "PATCH", cookie, body });
  assert.equal((await update({ status: "confirmed" })).status, 200);
  const res = await fetch(f.base + path);
  const calendar = await res.text();
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /^text\/calendar/);
  assert.match(res.headers.get("content-disposition"), /attachment/);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.ok(calendar.startsWith("BEGIN:VCALENDAR\r\n"));
  assert.ok(calendar.includes("DTSTART:20260926T050000Z\r\n"));
  assert.ok(calendar.includes("DTEND:20260926T070000Z\r\n"));
  assert.ok(calendar.includes("SUMMARY:Semka.kz - Loft 01\r\n"));
  for (const secret of [input().name, input().phone, input().comment, publicToken])
    assert.ok(!calendar.includes(secret));
  assert.equal((await update({ status: "cancelled", reason: "Тест" })).status, 200);
  assert.equal((await f.api(path)).status, 409);
});

test("catalogue and booking survive a database reopen; public receipt hides customer details", async (t) => {
  const f = await fixture(t);
  const catalog = await f.api("/api/locations");
  assert.equal(catalog.data.locations.length, locations.length);
  assert.equal(catalog.data.locations[0].id, "loft");
  const result = await f.book();
  assert.equal(result.status, 201);
  assert.equal(result.data.booking.totalPrice, 30000);
  assert.equal(result.data.booking.status, "pending");
  assert.equal(result.data.booking.endTime, "12:00");
  assert.equal(result.data.booking.expiresAt, "2026-09-25T07:00:00.000Z");
  assert.ok(!("phone" in result.data.booking));
  assert.ok(!("name" in result.data.booking));
  await f.restart();
  const read = await f.api(`/api/bookings/${result.data.booking.publicToken}`);
  assert.deepEqual(read.data.booking, result.data.booking);
  assert.equal(
    (await f.api(`/api/bookings/${result.data.booking.id}`)).status,
    404,
  );
  assert.equal((await f.api("/api/bookings")).status, 404);
  const availability = await f.api(
    "/api/locations/loft/availability?date=2026-09-26&duration=1",
  );
  assert.equal(
    availability.data.slots.find((s) => s.time === "10:00").available,
    false,
  );
  assert.equal(
    availability.data.slots.find((s) => s.time === "11:00").available,
    false,
  );
  assert.equal(
    availability.data.slots.find((s) => s.time === "12:00").available,
    true,
  );
});

test("simultaneous overlapping reservations accept exactly one; adjacent and other studios are available", async (t) => {
  const f = await fixture(t);
  const results = await Promise.all(Array.from({ length: 8 }, () => f.book()));
  assert.equal(results.filter((r) => r.status === 201).length, 1);
  assert.equal(
    results.filter(
      (r) => r.status === 409 && r.data.code === "SLOT_UNAVAILABLE",
    ).length,
    7,
  );
  assert.equal(
    (await f.book(input({ startTime: "09:00", duration: 1 }))).status,
    201,
  );
  assert.equal(
    (await f.book(input({ startTime: "12:00", duration: 1 }))).status,
    201,
  );
  assert.equal(
    (await f.book(input({ startTime: "11:00", duration: 2 }))).status,
    409,
  );
  assert.equal((await f.book(input({ locationId: "garden" }))).status, 201);
});

test("idempotency prevents duplicates and rejects key reuse with a changed payload", async (t) => {
  const f = await fixture(t);
  const key = randomUUID();
  const first = await f.book(input(), key);
  const second = await f.book(input(), key);
  assert.equal(first.status, 201);
  assert.equal(second.status, 200);
  assert.equal(second.headers.get("idempotency-replayed"), "true");
  assert.equal(first.data.booking.id, second.data.booking.id);
  const conflict = await f.book(input({ duration: 1 }), key);
  assert.equal(conflict.status, 409);
  assert.equal(conflict.data.code, "IDEMPOTENCY_CONFLICT");
  const samePhone = await f.book(input({ phone: "87771234567" }), key);
  assert.equal(samePhone.status, 200);
  f.setTime("2026-09-27T09:00:00+05:00");
  assert.equal((await f.book(input(), key)).data.booking.status, "expired");
});

test("two business hour holds skip closed time and expired holds release inventory", async (t) => {
  assert.equal(
    new Date(
      addBusinessHours(Date.parse("2026-09-25T20:30:00+05:00")),
    ).toISOString(),
    "2026-09-26T05:30:00.000Z",
  );
  assert.equal(
    new Date(
      addBusinessHours(Date.parse("2026-09-25T23:00:00+05:00")),
    ).toISOString(),
    "2026-09-26T06:00:00.000Z",
  );
  assert.equal(
    new Date(
      addBusinessHours(Date.parse("2026-09-25T08:00:00+05:00")),
    ).toISOString(),
    "2026-09-25T06:00:00.000Z",
  );
  const f = await fixture(t);
  f.setTime("2026-09-25T20:30:00+05:00");
  const created = await f.book(input({ date: "2026-09-27" }));
  assert.equal(created.status, 201);
  f.setTime("2026-09-26T10:29:59+05:00");
  assert.equal((await f.book(input({ date: "2026-09-27" }))).status, 409);
  f.setTime("2026-09-26T10:30:00+05:00");
  assert.equal(
    (await f.api(`/api/bookings/${created.data.booking.publicToken}`)).data
      .booking.status,
    "expired",
  );
  assert.equal((await f.book(input({ date: "2026-09-27" }))).status, 201);
  const cookie = await f.login();
  const expiredPatch = await f.api(
    `/api/admin/bookings/${created.data.booking.id}`,
    { method: "PATCH", body: { status: "confirmed" }, cookie },
  );
  assert.equal(expiredPatch.status, 409);
});

test("admin authentication, secure session storage, TTL and logout are enforced", async (t) => {
  const f = await fixture(t);
  assert.deepEqual((await f.api("/api/admin/session")).data, {
    authenticated: false,
  });
  assert.equal((await f.api("/api/admin/bookings")).status, 401);
  assert.equal((await f.api("/api/admin/blocks")).status, 401);
  assert.equal((await f.api("/api/admin/audit")).status, 401);
  const login = await f.api("/api/admin/login", {
    method: "POST",
    body: { password: PASSWORD },
  });
  const setCookie = login.headers.get("set-cookie");
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Strict/);
  assert.match(setCookie, /Max-Age=28800/);
  const cookie = setCookie.split(";")[0];
  const raw = cookie.split("=")[1];
  const session = await f.app.db.prepare("SELECT * FROM sessions").get();
  assert.notEqual(session.token_hash, raw);
  assert.equal(
    (await f.api("/api/admin/session", { cookie })).data.authenticated,
    true,
  );
  f.setTime(AT + 8 * 3600000);
  assert.equal((await f.api("/api/admin/bookings", { cookie })).status, 401);
  const newCookie = await f.login();
  assert.equal(
    (await f.api("/api/admin/logout", { method: "POST", cookie: newCookie }))
      .status,
    200,
  );
  assert.equal(
    (await f.api("/api/admin/bookings", { cookie: newCookie })).status,
    401,
  );
});

test("login throttles after five failures and resets after fifteen minutes", async (t) => {
  const f = await fixture(t);
  for (let i = 0; i < 5; i++)
    assert.equal(
      (
        await f.api("/api/admin/login", {
          method: "POST",
          body: { password: "wrong" },
        })
      ).status,
      401,
    );
  const blocked = await f.api("/api/admin/login", {
    method: "POST",
    body: { password: PASSWORD },
  });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get("retry-after"), "900");
  f.setTime(AT + 15 * 60000);
  assert.equal(
    (
      await f.api("/api/admin/login", {
        method: "POST",
        body: { password: PASSWORD },
      })
    ).status,
    200,
  );
});

test("only valid booking transitions are allowed, cancellation releases slot and audit records changes", async (t) => {
  const f = await fixture(t);
  const created = await f.book();
  const id = created.data.booking.id;
  const cookie = await f.login();
  const patch = (body) =>
    f.api(`/api/admin/bookings/${id}`, { method: "PATCH", body, cookie });
  assert.equal(
    (
      await f.api(`/api/admin/bookings/${id}`, {
        method: "PATCH",
        body: { status: "confirmed" },
      })
    ).status,
    401,
  );
  assert.equal((await patch({ status: "confirmed" })).status, 200);
  f.setTime(AT + 3 * 3600000);
  assert.equal(
    (await f.api(`/api/bookings/${created.data.booking.publicToken}`)).data
      .booking.status,
    "confirmed",
  );
  assert.equal(
    (await patch({ status: "rejected", reason: "Неверный переход" })).status,
    409,
  );
  assert.equal((await patch({ status: "cancelled" })).status, 400);
  assert.equal(
    (await patch({ status: "cancelled", reason: "По просьбе клиента" })).status,
    200,
  );
  assert.equal((await patch({ status: "confirmed" })).status, 409);
  const list = await f.api(
    "/api/admin/bookings?status=cancelled&q=%D0%BA%D0%BB%D0%B8%D0%B5%D0%BD%D1%82",
    { cookie },
  );
  assert.equal(list.data.bookings.length, 1);
  assert.equal(list.data.bookings[0].phone, "+77771234567");
  assert.equal((await f.book()).status, 201);
  const audit = await f.api("/api/admin/audit", { cookie });
  assert.ok(
    audit.data.events.some(
      (e) => e.entityId === id && e.action === "pending→confirmed",
    ),
  );
  assert.ok(
    audit.data.events.some(
      (e) => e.entityId === id && e.action === "confirmed→cancelled",
    ),
  );
});

test("blocks require admin, cannot overlap bookings, and removal restores availability", async (t) => {
  const f = await fixture(t);
  const body = {
    locationId: "loft",
    date: "2026-09-26",
    startTime: "10:00",
    duration: 2,
    reason: "Обслуживание зала",
  };
  assert.equal(
    (await f.api("/api/admin/blocks", { method: "POST", body })).status,
    401,
  );
  const cookie = await f.login();
  const block = await f.api("/api/admin/blocks", {
    method: "POST",
    body,
    cookie,
  });
  assert.equal(block.status, 201);
  assert.equal((await f.book()).status, 409);
  assert.equal(
    (
      await f.api("/api/admin/blocks", {
        method: "POST",
        body: { ...body, startTime: "11:00" },
        cookie,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await f.api("/api/locations/loft/availability?date=2026-09-26&duration=2")
    ).data.slots.find((s) => s.time === "09:00").available,
    false,
  );
  assert.equal(
    (await f.api("/api/admin/blocks", { cookie })).data.blocks.length,
    1,
  );
  assert.equal(
    (
      await f.api(`/api/admin/blocks/${block.data.block.id}`, {
        method: "DELETE",
        cookie,
      })
    ).status,
    200,
  );
  assert.equal((await f.book()).status, 201);
  assert.equal(
    (await f.api("/api/admin/blocks", { method: "POST", body, cookie })).status,
    409,
  );
});

test("validation rejects invalid dates, invalid intervals, missing consent and malformed inputs", async (t) => {
  const f = await fixture(t);
  const badCases = [
    [{ date: "2026-02-30" }, "INVALID_DATE"],
    [{ date: "2026-09-24" }, "PAST_DATE"],
    [{ date: "2027-01-01" }, "DATE_TOO_FAR"],
    [{ date: "2026-09-25", startTime: "10:00" }, "PAST_TIME"],
    [{ startTime: "10:30" }, "INVALID_TIME"],
    [{ startTime: "20:00", duration: 2 }, "AFTER_CLOSING"],
    [{ duration: 0 }, "INVALID_DURATION"],
    [{ duration: 9 }, "INVALID_DURATION"],
    [{ duration: "2" }, "INVALID_DURATION"],
    [{ consent: false }, "CONSENT_REQUIRED"],
    [{ phone: "+1 555 123 1234" }, "INVALID_PHONE"],
    [{ name: "A" }, "VALIDATION"],
    [{ comment: "x".repeat(1001) }, "VALIDATION"],
  ];
  for (const [changes, code] of badCases) {
    const result = await f.book(input(changes));
    assert.equal(result.status, 400, JSON.stringify(changes));
    assert.equal(result.data.code, code);
  }
  assert.equal((await f.book(input({ locationId: "unknown" }))).status, 404);
  assert.equal(
    (await f.api("/api/bookings", { method: "POST", body: input() })).data.code,
    "IDEMPOTENCY_REQUIRED",
  );
  assert.equal(
    (
      await f.api("/api/bookings", {
        method: "POST",
        body: "{ broken",
        key: randomUUID(),
      })
    ).data.code,
    "INVALID_JSON",
  );
  assert.equal(
    (
      await f.api("/api/bookings", {
        method: "POST",
        body: "x".repeat(17000),
        key: randomUUID(),
      })
    ).status,
    413,
  );
  assert.equal(
    (
      await f.api(
        "/api/locations/loft/availability?date=2026-09-26&duration=1.5",
      )
    ).status,
    400,
  );
  assert.equal(
    (await f.api("/api/locations/loft/availability?date=2026-09-26&duration=0"))
      .status,
    400,
  );
});

test("cross origin mutations are denied even with a valid admin session; responses have security headers", async (t) => {
  const f = await fixture(t);
  const cookie = await f.login();
  const response = await f.api("/api/admin/logout", {
    method: "POST",
    cookie,
    headers: { Origin: "https://attacker.example" },
  });
  assert.equal(response.status, 403);
  assert.equal(
    (await f.api("/api/admin/session", { cookie })).data.authenticated,
    true,
  );
  const missing = await fetch(f.base + "/api/admin/logout", {
    method: "POST",
    headers: { Cookie: cookie },
  });
  assert.equal(missing.status, 403);
  const health = await f.api("/api/health");
  assert.equal(health.headers.get("x-content-type-options"), "nosniff");
  assert.equal(health.headers.get("referrer-policy"), "no-referrer");
  assert.equal(health.headers.get("cache-control"), "no-store");
  const originalPing = f.app.db.ping, originalPrepare = f.app.db.prepare;
  try {
    f.app.db.ping = async () => { throw new Error('isolated readiness failure'); };
    f.app.db.prepare = () => { throw new Error('catalog must not run before health'); };
    const unavailable = await f.api('/api/health');
    assert.equal(unavailable.status,503);
    assert.equal(unavailable.data.code,'DATABASE_UNAVAILABLE');
  } finally { f.app.db.ping = originalPing; f.app.db.prepare = originalPrepare; }
});

test("static frontend routes work without exposing source files or dotfiles", async (t) => {
  const f = await fixture(t);
  await mkdir(join(f.dir, "dist"), { recursive: true });
  await writeFile(
    join(f.dir, "dist/index.html"),
    "<!doctype html><title>MVP</title>",
  );
  await writeFile(join(f.dir, "dist/.env"), "SECRET=bad");
  await writeFile(join(f.dir, "dist/flow-core.mjs"), "export const ready = true;");
  const module = await fetch(f.base + "/flow-core.mjs");
  assert.equal(module.status, 200);
  assert.match(module.headers.get("content-type"), /^text\/javascript/);
  const route = await fetch(f.base + "/booking/receipt");
  assert.equal(route.status, 200);
  assert.match(await route.text(), /MVP/);
  assert.equal((await fetch(f.base + "/.env")).status, 404);
  assert.equal((await fetch(f.base + "/%2eenv")).status, 404);
  assert.equal((await fetch(f.base + "/missing.svg")).status, 404);
  assert.equal((await fetch(f.base + "/server/app.mjs")).status, 404);
});
