const historyLabels = {
  created: 'Заявка отправлена',
  'pending→confirmed': 'Время подтверждено',
  'pending→rejected': 'Заявка отклонена',
  'pending→cancelled': 'Заявка отменена',
  'confirmed→cancelled': 'Подтверждённая аренда отменена',
  expired: 'Срок подтверждения истёк',
};
export function unreadMessagesSql(actor) {
  if (!['client', 'owner'].includes(actor)) throw new Error('Invalid conversation actor');
  const sender = actor === 'owner' ? 'client' : 'owner';
  return `(SELECT COUNT(*) FROM booking_messages m WHERE m.booking_id=b.id AND m.sender='${sender}' AND m.id>COALESCE((SELECT r.last_read_id FROM booking_message_reads r WHERE r.booking_id=b.id AND r.actor='${actor}'),0))`;
}
const messageDto = row => ({ id: String(row.id), sender: row.sender, text: row.body, createdAt: row.created_at });
export function createConversations({ db, now, fail, send, jsonBody, textField, requireUser, inventoryKey, expire }) {
  async function resolve(req, route, owner) {
    let row;
    if (owner) {
      const user = await requireUser(req);
      if (user.role !== 'studio_owner') fail(403, 'Войдите как владелец площадки.', 'OWNER_REQUIRED');
      row = await db.prepare('SELECT b.*,l.owner_id FROM bookings b JOIN listings l ON l.id=b.location_id WHERE b.id=? AND l.owner_id=?').get(route, user.id);
    } else row = await db.prepare('SELECT b.*,l.owner_id FROM bookings b JOIN listings l ON l.id=b.location_id WHERE b.public_token=?').get(route);
    if (!row) fail(404, 'Заявка не найдена.', 'BOOKING_NOT_FOUND');
    await db.transaction(tx => expire(tx, row.location_id, row.date), [inventoryKey(row.location_id, row.date)]);
    row.status = (await db.prepare('SELECT status FROM bookings WHERE id=?').get(row.id)).status;
    return row;
  }
  async function handle(req, res, path, method, url) {
    const client = path.match(/^\/api\/bookings\/([a-f0-9]{48})\/(conversation|history)(?:\/(read))?$/);
    const owner = path.match(/^\/api\/owner\/bookings\/([a-f0-9-]{36})\/(conversation|history)(?:\/(read))?$/);
    const route = owner || client;
    if (!route) return false;
    const [, id, resource, action] = route;
    if (!['GET', 'POST'].includes(method) || resource === 'history' && (method !== 'GET' || action) || action && method !== 'POST') fail(405, 'Метод не поддерживается.', 'METHOD_NOT_ALLOWED');
    const booking = await resolve(req, id, Boolean(owner)), actor = owner ? 'owner' : 'client';
    if (resource === 'history') {
      const actions = Object.keys(historyLabels);
      const rows = await db.prepare(`SELECT id,action,created_at FROM audit WHERE entity_id=? AND action IN (${actions.map(() => '?').join(',')}) ORDER BY id DESC LIMIT 20`).all(booking.id, ...actions);
      send(res, 200, { events: rows.reverse().map(row => ({ id: String(row.id), label: historyLabels[row.action], createdAt: row.created_at })) }); return true;
    }
    const unread = async () => Number((await db.prepare(`SELECT ${unreadMessagesSql(actor)} AS unread FROM bookings b WHERE b.id=?`).get(booking.id)).unread);
    const available = Boolean(booking.owner_id), canWrite = available && ['pending', 'confirmed'].includes(booking.status);
    if (method === 'GET') {
      const summary = { available, canWrite, bookingStatus: booking.status, actor, unread: await unread() };
      if (url.searchParams.get('summary') === '1') { send(res, 200, summary); return true; }
      const before = url.searchParams.get('before'), after = url.searchParams.get('after');
      if (before !== null && after !== null || [before, after].some(v => v !== null && !/^[1-9]\d{0,17}$/.test(v))) fail(400, 'Некорректная страница переписки.', 'INVALID_CURSOR');
      const cursor = before || after;
      const rows = await db.prepare(`SELECT id,sender,body,created_at FROM booking_messages WHERE booking_id=? ${cursor ? `AND id${after ? '>' : '<'}?` : ''} ORDER BY id ${after ? 'ASC' : 'DESC'} LIMIT 51`).all(booking.id, ...(cursor ? [cursor] : []));
      const hasMore = rows.length > 50, page = rows.slice(0, 50), messages = (after ? page : page.reverse()).map(messageDto);
      send(res, 200, { ...summary, messages, hasMore, before: messages[0]?.id || null }); return true;
    }
    const body = await jsonBody(req);
    if (action === 'read') {
      if (typeof body.through !== 'string' || !/^[1-9]\d{0,17}$/.test(body.through)) fail(400, 'Укажите прочитанное сообщение.', 'INVALID_MESSAGE');
      const message = await db.prepare('SELECT id FROM booking_messages WHERE booking_id=? AND id=?').get(booking.id, body.through);
      if (!message) fail(404, 'Сообщение не найдено в этой заявке.', 'MESSAGE_NOT_FOUND');
      await db.transaction(async tx => {
        await tx.prepare('INSERT INTO booking_message_reads(booking_id,actor,last_read_id) VALUES(?,?,?) ON CONFLICT(booking_id,actor) DO UPDATE SET last_read_id=CASE WHEN booking_message_reads.last_read_id<excluded.last_read_id THEN excluded.last_read_id ELSE booking_message_reads.last_read_id END').run(booking.id, actor, body.through);
      }, ['conversation:read:' + booking.id + ':' + actor]);
      send(res, 200, { unread: await unread() }); return true;
    }
    if (!available) fail(409, 'У образца карточки нет владельца для переписки.', 'EXAMPLE_LOCATION');
    const text = textField(body.text, 'Сообщение', { min: 1, max: 2000 });
    if (typeof body.requestId !== 'string' || !/^[a-f0-9-]{36}$/i.test(body.requestId)) fail(400, 'Обновите идентификатор отправки.', 'INVALID_REQUEST_ID');
    const result = await db.transaction(async tx => {
      const previous = await tx.prepare('SELECT * FROM booking_messages WHERE booking_id=? AND sender=? AND request_id=?').get(booking.id, actor, body.requestId);
      if (previous) {
        if (previous.body !== text) fail(409, 'Этот идентификатор уже использован для другого сообщения.', 'IDEMPOTENCY_MISMATCH');
        return { replayed: true, message: messageDto(previous) };
      }
      await expire(tx, booking.location_id, booking.date);
      const current = await tx.prepare('SELECT status FROM bookings WHERE id=?').get(booking.id);
      if (!['pending', 'confirmed'].includes(current.status)) fail(409, 'Заявка закрыта. Переписка доступна для чтения.', 'CONVERSATION_CLOSED');
      const count = await tx.prepare('SELECT COUNT(*) AS count FROM booking_messages WHERE booking_id=? AND sender=? AND created_at>?').get(booking.id, actor, new Date(now() - 60000).toISOString());
      if (Number(count.count) >= 10) fail(429, 'Отправлено много сообщений. Подождите минуту.', 'RATE_LIMIT');
      await tx.prepare('INSERT INTO booking_messages(booking_id,sender,body,request_id,created_at) VALUES(?,?,?,?,?)').run(booking.id, actor, text, body.requestId, new Date(now()).toISOString());
      const row = await tx.prepare('SELECT * FROM booking_messages WHERE booking_id=? AND sender=? AND request_id=?').get(booking.id, actor, body.requestId);
      return { replayed: false, message: messageDto(row) };
    }, [inventoryKey(booking.location_id, booking.date)]);
    send(res, result.replayed ? 200 : 201, result); return true;
  }
  return { handle };
}
