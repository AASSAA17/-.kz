import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture, AT } from './helpers.mjs';
import { unreadMessagesSql } from '../server/conversations.mjs';

test('sample bookings have honest read-only conversation and expiry history; access and methods are checked', async t => {
  const f = await fixture(t), booking = (await f.book()).data.booking;
  const path = '/api/bookings/' + booking.publicToken + '/conversation';
  assert.equal((await f.api(path)).data.available, false);
  assert.equal((await f.api(path, { method: 'POST', body: { text: 'Кому?', requestId: randomUUID() } })).status, 409);
  assert.equal((await f.api(path, { method: 'DELETE' })).status, 405);
  assert.equal((await f.api(path + '/read')).status, 405);
  assert.equal((await f.api(path + '/read', { method: 'POST', body: { through: 1 } })).status, 400);
  assert.equal((await f.api(path.replace('conversation', 'history'), { method: 'POST', body: {} })).status, 405);
  f.setTime(AT + 3 * 3600000);
  const history = (await f.api(path.replace('conversation', 'history'))).data.events;
  assert.deepEqual(history.map(e => e.label), ['Заявка отправлена', 'Срок подтверждения истёк']);
  assert.throws(() => unreadMessagesSql("owner' OR 1=1"));
});
