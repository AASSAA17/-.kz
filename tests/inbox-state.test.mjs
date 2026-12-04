import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeMessages } from '../src/conversation-state.mjs';
import { filterOwnerBookings } from '../src/owner-inbox.mjs';
test('messages merge older pages, retries and new deliveries without losing large serial IDs', () => {
  const current = [{ id: '9007199254740993', text: 'Старое' }, { id: '9007199254740995', text: 'Новое' }];
  const result = mergeMessages(current, [{ id: '9007199254740992', text: 'Раннее' }, { id: '9007199254740993', text: 'Повтор' }]);
  assert.deepEqual(result.map(m => m.id), ['9007199254740992','9007199254740993','9007199254740995']);
  assert.equal(result[1].text, 'Повтор'); assert.equal(current[0].text, 'Старое');
});
test('owner inbox combines text, date, unread and real booking statuses without mutating source', () => {
  const rows = [{ id:'1',locationId:'a',name:'Арсен',phone:'+77001234567',locationName:'Студия',date:'2026-12-05',status:'pending',unreadMessages:2 },{ id:'2',locationId:'b',name:'Адильжан',phone:'+77007654321',locationName:'Лофт',date:'2026-12-06',status:'cancelled',unreadMessages:0 }];
  assert.deepEqual(filterOwnerBookings(rows),rows);
  assert.deepEqual(filterOwnerBookings(rows,{locationId:'b'}).map(b=>b.id),['2']);
  assert.deepEqual(filterOwnerBookings(rows,{locationId:'b',date:'2026-12-05'}),[]);
  assert.deepEqual(filterOwnerBookings(rows,{status:'unread',query:'  АРСЕН ',date:'2026-12-05'}).map(b=>b.id),['1']);
  assert.equal(filterOwnerBookings(rows,{status:'confirmed'}).length,0);
  assert.deepEqual(filterOwnerBookings(rows,{status:'closed',query:'7654'}).map(b=>b.id),['2']);
  assert.equal(filterOwnerBookings(rows,{date:'2026-12-07'}).length,0);assert.equal(rows.length,2);
});
