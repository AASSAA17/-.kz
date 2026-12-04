import { randomUUID } from 'node:crypto';
import { unreadMessagesSql } from './conversations.mjs';
import { locations as examples } from './locations.mjs';

export async function createMarketplace({ db, now, fail, textField, requireUser, requireAdmin, jsonBody, send, validateDate, inventoryKey, interval, expire, conflict, audit, bookingDto, blockDto }) {
  const stamp = () => new Date(now()).toISOString();
  await db.transaction(async tx => {
    for (const [sortOrder, example] of examples.entries()) {
      await tx.prepare("INSERT INTO listings(id,owner_id,status,data_json,updated_at) VALUES(?,NULL,'published',?,?) ON CONFLICT(id) DO NOTHING")
        .run(example.id, JSON.stringify({ ...example, sortOrder, demo: true, quiet: 'unknown', rules: 'Образец условий: уточните комплектацию и правила перед выбором.', included: example.amenities }), stamp());
      // Migrate only original seeded copy; never rewrite an owner's card.
      const old = await tx.prepare('SELECT owner_id,data_json FROM listings WHERE id=?').get(example.id);
      if (!old.owner_id && /демонстрац/i.test(old.data_json)) {
        const saved = JSON.parse(old.data_json);
        await tx.prepare('UPDATE listings SET data_json=? WHERE id=? AND owner_id IS NULL').run(JSON.stringify({ ...saved, description: example.description, address: example.address, rules: 'Образец условий: уточните комплектацию и правила перед выбором.' }), example.id);
      }
    }
  }, ['catalog:seed']);
  const catalog = async (tx = db) => (await tx.prepare('SELECT * FROM listings ORDER BY updated_at,id').all()).map(row => ({ ...JSON.parse(row.data_json), id: row.id, ownerId: row.owner_id, status: row.status, moderationNote: row.moderation_note })).sort((a,b) => (a.sortOrder ?? 100)-(b.sortOrder ?? 100));
  const publicLocation = ({ ownerId, status, moderationNote, ...data }) => data;
  async function owner(req) {
    const user = await requireUser(req);
    if (user.role !== 'studio_owner') fail(403, 'Сначала подключите кабинет владельца.', 'OWNER_REQUIRED');
    return user;
  }
  async function own(tx, id, user) {
    const row = await tx.prepare('SELECT * FROM listings WHERE id=? AND owner_id=?').get(id, user.id);
    if (!row) fail(404, 'Площадка не найдена в вашем кабинете.', 'LOCATION_NOT_FOUND');
    return row;
  }
  function number(value, name, min, max) {
    if (!Number.isSafeInteger(value) || value < min || value > max) fail(400, `Проверьте поле «${name}»: ${min}–${max}.`, 'VALIDATION');
    return value;
  }
  function url(value, optional = false) {
    if (optional && !value) return '';
    if (typeof value !== 'string' || value.length > 1000) fail(400, 'Проверьте ссылку на фото или видео.', 'INVALID_MEDIA');
    try { const parsed = new URL(value); if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw Error(); return parsed.href; }
    catch { fail(400, 'Фото и видео должны иметь публичную HTTPS-ссылку.', 'INVALID_MEDIA'); }
  }
  function data(body, id) {
    const name = textField(body.name, 'Название', { min: 3, max: 100 });
    const description = textField(body.description, 'Описание', { min: 30, max: 2000 });
    const type = textField(body.type, 'Тип пространства', { min: 3, max: 40 });
    if (!['Студия', 'Лофт', 'Зал', 'Интерьерная площадка', 'Другое'].includes(type)) fail(400, 'Выберите тип площадки.', 'VALIDATION');
    if (!Array.isArray(body.photos) || body.photos.length < 1 || body.photos.length > 5) fail(400, 'Добавьте от одного до пяти собственных фото.', 'INVALID_MEDIA');
    const photos = [...new Set(body.photos.map(item => url(item)))];
    const lines = (value, name) => textField(value, name, { max: 1000 }).split('\n').map(s => s.trim()).filter(Boolean).slice(0, 15);
    if (!['unknown', 'confirmed', 'no'].includes(body.quiet)) fail(400, 'Укажите, подтверждена ли тишина.', 'VALIDATION');
    const amenities = lines(body.amenities || '', 'Удобства');
    return { id, slug: id, name, type, city: 'Астана', demo: false, description, shortDescription: description.slice(0, 150),
      address: textField(body.address, 'Адрес в Астане', { min: 8, max: 250 }), price: number(body.price, 'Цена за час', 1000, 1000000),
      capacity: number(body.capacity, 'Вместимость', 1, 250), area: number(body.area, 'Площадь', 1, 10000),
      image: photos[0], gallery: photos, video: url(body.video, true), amenities,
      included: lines(body.included || '', 'Входит в аренду'), quiet: body.quiet,
      rules: textField(body.rules, 'Правила', { min: 10, max: 1500 }) };
  }
  function scheduleTime(body, date) {
    if (!/^(09|1\d|20):00$/.test(body.startTime) || !/^(1\d|20|21):00$/.test(body.endTime) || body.startTime >= body.endTime || Date.parse(`${date}T${body.startTime}:00+05:00`) <= now()) fail(400, 'Выберите будущий интервал с 09:00 до 21:00.', 'INVALID_TIME');
  }
  async function saveSchedule(tx, id, date, body) {
    await expire(tx, id, date);
    const outside = await tx.prepare("SELECT id FROM bookings WHERE location_id=? AND date=? AND status IN ('pending','confirmed') AND (start_time<? OR end_time>?) LIMIT 1").get(id, date, body.startTime, body.endTime);
    if (outside) fail(409, `${date}: новый интервал исключает действующую заявку. Измените часы или сначала согласуйте отмену.`, 'ACTIVE_BOOKING');
    await tx.prepare('INSERT INTO listing_windows(location_id,date,start_time,end_time) VALUES(?,?,?,?) ON CONFLICT(location_id,date) DO UPDATE SET start_time=excluded.start_time,end_time=excluded.end_time').run(id, date, body.startTime, body.endTime);
    await audit(tx, id, 'schedule_opened', `${date} ${body.startTime}–${body.endTime}`);
  }
  async function handle(req, res, path, method) {
    if (path === '/api/owner/enroll' && method === 'POST') {
      const user = await requireUser(req); const body = await jsonBody(req);
      const name = textField(body.businessName, 'ИП или организация', { min: 3, max: 150 });
      if (!['ip', 'organization'].includes(body.businessType) || body.accept !== true) fail(400, 'Укажите тип организации и подтвердите право размещать площадку.', 'VALIDATION');
      await db.transaction(async tx => {
        await tx.prepare('INSERT INTO owner_profiles(user_id,business_name,business_type,created_at) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET business_name=excluded.business_name,business_type=excluded.business_type').run(user.id, name, body.businessType, stamp());
        await tx.prepare("UPDATE users SET role='studio_owner',updated_at=? WHERE id=? AND role='client'").run(stamp(), user.id);
        await audit(tx, user.id, 'owner_enrolled', 'Создан кабинет владельца; юридическая проверка не проводилась');
      }, ['owner:' + user.id]);
      send(res, 200, { ok: true }); return true;
    }
    if (path === '/api/admin/locations' && method === 'GET') {
      await requireAdmin(req); send(res, 200, { locations: await catalog() }); return true;
    }
    const moderation = path.match(/^\/api\/admin\/locations\/([a-z0-9-]{1,60})$/);
    if (moderation && method === 'PATCH') {
      await requireAdmin(req); const body = await jsonBody(req);
      if (!['published', 'rejected'].includes(body.status)) fail(400, 'Выберите решение модерации.', 'VALIDATION');
      const note = textField(body.note || '', 'Комментарий модератора', { min: body.status === 'rejected' ? 3 : 0, max: 500 });
      await db.transaction(async tx => {
        const row = await tx.prepare('SELECT * FROM listings WHERE id=?').get(moderation[1]);
        if (!row || !row.owner_id) fail(404, 'Заявка на размещение не найдена.', 'LOCATION_NOT_FOUND');
        if (row.status !== 'pending') fail(409, 'Эта карточка уже обработана или не отправлена на модерацию.', 'INVALID_TRANSITION');
        await tx.prepare('UPDATE listings SET status=?,moderation_note=?,updated_at=? WHERE id=?').run(body.status, note, stamp(), row.id);
        await audit(tx, row.id, 'listing_' + body.status, note || 'Карточка одобрена модератором');
      }, ['listing:' + moderation[1]]);
      send(res, 200, { ok: true }); return true;
    }
    if (!path.startsWith('/api/owner/')) return false;
    const user = await owner(req);
    if (path === '/api/owner/dashboard' && method === 'GET') {
      const mine = (await catalog()).filter(loc => loc.ownerId === user.id);
      const bookings = await db.prepare('SELECT b.* FROM bookings b JOIN listings l ON l.id=b.location_id WHERE l.owner_id=? ORDER BY b.created_at DESC,b.id').all(user.id);
      for (const b of bookings) await db.transaction(tx => expire(tx, b.location_id, b.date), [inventoryKey(b.location_id, b.date)]);
      const current = await db.prepare(`SELECT b.*,${unreadMessagesSql('owner')} AS unread_messages,p.requested_at AS payment_requested_at,p.instructions AS payment_instructions,p.responded_at AS payment_responded_at FROM bookings b JOIN listings l ON l.id=b.location_id LEFT JOIN payment_requests p ON p.booking_id=b.id WHERE l.owner_id=? ORDER BY b.created_at DESC,b.id`).all(user.id);
      const windows = await db.prepare('SELECT w.* FROM listing_windows w JOIN listings l ON l.id=w.location_id WHERE l.owner_id=? ORDER BY w.date').all(user.id);
      const blocks = await db.prepare('SELECT b.* FROM blocks b JOIN listings l ON l.id=b.location_id WHERE l.owner_id=? ORDER BY b.date,b.start_time').all(user.id);
      send(res, 200, { locations: mine, bookings: current.map(b => bookingDto(b, mine)), windows, blocks: blocks.map(b => blockDto(b, mine)) }); return true;
    }
    const listing = path.match(/^\/api\/owner\/locations(?:\/([a-z0-9-]{1,60}))?(?:\/(submit|schedule))?$/);
    if (listing && !listing[2] && (method === 'POST' && !listing[1] || method === 'PATCH' && listing[1])) {
      const id = listing[1] || randomUUID(); const value = data(await jsonBody(req), id);
      await db.transaction(async tx => {
        if (listing[1]) await own(tx, id, user);
        // Editing always returns the card to draft. Existing reservations remain intact.
        if (listing[1]) await tx.prepare("UPDATE listings SET data_json=?,status='draft',moderation_note='',updated_at=? WHERE id=?").run(JSON.stringify(value), stamp(), id);
        else await tx.prepare("INSERT INTO listings(id,owner_id,status,data_json,updated_at) VALUES(?,?,'draft',?,?)").run(id, user.id, JSON.stringify(value), stamp());
        await audit(tx, id, 'listing_saved', 'Владелец сохранил черновик');
      }, ['listing:' + id]);
      send(res, listing[1] ? 200 : 201, { location: value }); return true;
    }
    if (listing?.[2] === 'submit' && method === 'POST') {
      await db.transaction(async tx => {
        const row = await own(tx, listing[1], user);
        if (!['draft', 'rejected'].includes(row.status)) fail(409, 'Карточка уже отправлена или опубликована.', 'INVALID_TRANSITION');
        await tx.prepare("UPDATE listings SET status='pending',moderation_note='',updated_at=? WHERE id=?").run(stamp(), row.id);
        await audit(tx, row.id, 'listing_submitted', 'Карточка направлена на ручную модерацию');
      }, ['listing:' + listing[1]]);
      send(res, 200, { ok: true }); return true;
    }
    if (listing?.[2] === 'schedule' && method === 'PUT') {
      const body = await jsonBody(req); const date = validateDate(body.date, now());
      scheduleTime(body, date);
      await db.transaction(async tx => {
        await own(tx, listing[1], user); await saveSchedule(tx, listing[1], date, body);
      }, [inventoryKey(listing[1], date), 'listing:' + listing[1]]);
      send(res, 200, { ok: true }); return true;
    }
    const batch = path.match(/^\/api\/owner\/locations\/([a-z0-9-]{1,60})\/schedule\/batch$/);
    if (batch && method === 'PUT') {
      const body = await jsonBody(req);
      if (!Array.isArray(body.dates) || body.dates.length < 1 || body.dates.length > 7 || new Set(body.dates).size !== body.dates.length) fail(400, 'Выберите от одной до семи разных дат.', 'INVALID_DATES');
      const dates = body.dates.map(date => validateDate(date, now())).sort();
      for (const date of dates) scheduleTime(body, date);
      await db.transaction(async tx => {
        await own(tx, batch[1], user);
        // One transaction: a conflict on the last date rolls back every earlier change.
        for (const date of dates) await saveSchedule(tx, batch[1], date, body);
      }, ['listing:' + batch[1], ...dates.map(date => inventoryKey(batch[1], date))]);
      send(res, 200, { ok: true, dates }); return true;
    }
    const closeDay = path.match(/^\/api\/owner\/locations\/([a-z0-9-]{1,60})\/schedule\/(\d{4}-\d{2}-\d{2})$/);
    if (closeDay && method === 'DELETE') {
      await db.transaction(async tx => {
        await own(tx, closeDay[1], user); await expire(tx, closeDay[1], closeDay[2]);
        if (await tx.prepare("SELECT id FROM bookings WHERE location_id=? AND date=? AND status IN ('pending','confirmed') LIMIT 1").get(closeDay[1], closeDay[2])) fail(409, 'На этот день есть действующие заявки.', 'ACTIVE_BOOKING');
        await tx.prepare('DELETE FROM listing_windows WHERE location_id=? AND date=?').run(closeDay[1], closeDay[2]);
        await audit(tx, closeDay[1], 'schedule_closed', closeDay[2]);
      }, [inventoryKey(closeDay[1], closeDay[2])]);
      send(res, 200, { ok: true }); return true;
    }
    const booking = path.match(/^\/api\/owner\/bookings\/([a-f0-9-]{36})$/);
    if (booking && method === 'PATCH') {
      const body = await jsonBody(req);
      if (!['confirmed', 'rejected', 'cancelled'].includes(body.status)) fail(400, 'Неизвестный статус.', 'INVALID_STATUS');
      const reason = textField(body.reason || '', 'Причина', { min: body.status === 'confirmed' ? 0 : 3, max: 500 });
      const target = await db.prepare('SELECT b.* FROM bookings b JOIN listings l ON l.id=b.location_id WHERE b.id=? AND l.owner_id=?').get(booking[1], user.id);
      if (!target) fail(404, 'Заявка не найдена.', 'BOOKING_NOT_FOUND');
      await db.transaction(async tx => {
        await own(tx, target.location_id, user); await expire(tx, target.location_id, target.date);
        const row = await tx.prepare('SELECT * FROM bookings WHERE id=?').get(target.id);
        if (!({ pending: ['confirmed', 'rejected', 'cancelled'], confirmed: ['cancelled'] }[row.status]?.includes(body.status))) fail(409, 'Статус уже изменился. Обновите кабинет.', 'INVALID_TRANSITION');
        if (body.status === 'confirmed' && Date.parse(`${row.date}T${row.start_time}:00+05:00`) <= now()) fail(409, 'Время съёмки уже прошло.', 'PAST_TIME');
        await tx.prepare('UPDATE bookings SET status=?,reason=?,updated_at=? WHERE id=?').run(body.status, reason, stamp(), row.id);
        await audit(tx, row.id, `${row.status}→${body.status}`, reason || 'Подтверждено владельцем');
      }, [inventoryKey(target.location_id, target.date)]);
      send(res, 200, { ok: true }); return true;
    }
    if (path === '/api/owner/blocks' && method === 'POST') {
      const body = await jsonBody(req); const slot = interval(body, now());
      const reason = textField(body.reason, 'Причина блокировки', { min: 3, max: 500 });
      await db.transaction(async tx => {
        await own(tx, body.locationId, user); await expire(tx, body.locationId, slot.date);
        if (await conflict(tx, body.locationId, slot.date, slot.startTime, slot.endTime)) fail(409, 'Время уже занято заявкой или блокировкой.', 'SLOT_UNAVAILABLE');
        const id = randomUUID();
        await tx.prepare('INSERT INTO blocks(id,location_id,date,start_time,end_time,duration,reason,created_at) VALUES(?,?,?,?,?,?,?,?)').run(id, body.locationId, slot.date, slot.startTime, slot.endTime, slot.duration, reason, stamp());
        await audit(tx, id, 'blocked', reason);
      }, [inventoryKey(body.locationId, slot.date)]);
      send(res, 201, { ok: true }); return true;
    }
    const unblock = path.match(/^\/api\/owner\/blocks\/([a-f0-9-]{36})$/);
    if (unblock && method === 'DELETE') {
      const row = await db.prepare('SELECT b.* FROM blocks b JOIN listings l ON l.id=b.location_id WHERE b.id=? AND l.owner_id=?').get(unblock[1], user.id);
      if (!row) fail(404, 'Блокировка не найдена.', 'BLOCK_NOT_FOUND');
      await db.transaction(async tx => { await own(tx, row.location_id, user); await tx.prepare('DELETE FROM blocks WHERE id=?').run(row.id); await audit(tx, row.id, 'unblocked', row.reason); }, [inventoryKey(row.location_id, row.date)]);
      send(res, 200, { ok: true }); return true;
    }
    fail(404, 'Действие владельца не найдено.', 'NOT_FOUND');
  }
  return { catalog, publicLocation, handle };
}
