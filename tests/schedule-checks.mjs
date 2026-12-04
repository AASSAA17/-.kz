import assert from 'node:assert/strict';
import { input } from './helpers.mjs';

export async function exerciseSchedule(a, b, id, cookie, other, booking) {
  const path = `/api/owner/locations/${id}/schedule/batch`;
  const dates = ['2026-10-10','2026-10-11'];
  const body = { dates, startTime: '09:00', endTime: '20:00' };
  const put = (payload, who = cookie, instance = a) => instance.api(path, { method: 'PUT', cookie: who, body: payload });
  assert.equal((await a.api(path,{method:'PUT',body})).status,401);
  assert.equal((await put(body,other)).status,404);
  for (const change of [{dates:[]},{dates:[...dates,dates[0]]},{dates:Array.from({length:8},(_,i)=>`2026-10-${10+i}`)},{dates:['2026-02-30']},{dates:['2027-01-01']},{dates:['2026-09-24']},{dates:[null]},{startTime:'08:00'},{endTime:'09:00'},{startTime:'10:30'}]) assert.equal((await put({...body,...change})).status,400);
  assert.equal((await a.api(path,{method:'PUT',cookie,body,headers:{Origin:'https://other.example'}})).status,403);
  const opened = await put(body,cookie,b); assert.equal(opened.status,200); assert.deepEqual(opened.data.dates,dates);
  const before = (await a.api('/api/owner/dashboard',{cookie})).data;
  const beforeAudit = Number((await a.app.db.prepare("SELECT COUNT(*) AS count FROM audit WHERE entity_id=? AND action='schedule_opened'").get(id)).count);
  const conflict = await put({dates:['2026-10-02',booking.date],startTime:'12:00',endTime:'18:00'});
  assert.equal(conflict.status,409); assert.equal(conflict.data.code,'ACTIVE_BOOKING');
  const after = (await b.api('/api/owner/dashboard',{cookie})).data;
  assert.deepEqual(after.windows,before.windows,'a conflict on the second date rolls back the first date');
  assert.equal(Number((await a.app.db.prepare("SELECT COUNT(*) AS count FROM audit WHERE entity_id=? AND action='schedule_opened'").get(id)).count),beforeAudit,'failed batch leaves no partial audit');
  const block=await a.api('/api/owner/blocks',{method:'POST',cookie,body:{locationId:id,date:dates[0],startTime:'13:00',duration:2,reason:'Внешняя аренда'}});assert.equal(block.status,201);
  assert.equal((await put({...body,startTime:'10:00',endTime:'18:00'})).status,200);
  const availability=(await b.api(`/api/locations/${id}/availability?date=${dates[0]}&duration=1`)).data;
  assert.equal(availability.slots.find(s=>s.time==='13:00').available,false);
  assert.equal(availability.slots.find(s=>s.time==='15:00').available,true);
  await a.restart();
  assert.equal((await a.api('/api/owner/dashboard',{cookie})).data.windows.find(w=>w.date===dates[1]).end_time,'18:00');
  const raceDate='2026-10-12', adjacent='2026-10-13';
  await put({...body,dates:[raceDate,adjacent]});
  const results=await Promise.all([a.book(input({locationId:id,date:raceDate,startTime:'18:00',duration:1})),put({dates:[raceDate,adjacent],startTime:'09:00',endTime:'17:00'},cookie,b)]);
  assert.deepEqual(results.map(r=>r.status).sort(),results[0].status===201?[201,409]:[200,409]);
  const final=(await a.api('/api/owner/dashboard',{cookie})).data;
  assert.equal(final.windows.find(w=>w.date===adjacent).end_time,results[0].status===201?'20:00':'17:00');
  for(const row of final.bookings.filter(x=>x.status==='pending'||x.status==='confirmed')) {
    const shift=final.windows.find(w=>w.location_id===row.locationId&&w.date===row.date);
    assert.ok(shift&&shift.start_time<=row.startTime&&shift.end_time>=row.endTime,'every active booking remains inside its shift');
  }
}
