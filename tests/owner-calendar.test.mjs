import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarDate, ownerWeek } from '../src/owner-calendar.mjs';

test('owner week crosses year boundaries, preserves statuses, excludes expired holds and separates past hours', () => {
  const now=Date.parse('2026-12-31T10:00:00+05:00');
  const model=ownerWeek({locationId:'a',date:'2026-12-31',now,
    windows:[{location_id:'a',date:'2026-12-31',start_time:'09:00',end_time:'21:00'}],
    bookings:[{id:'1',locationId:'a',date:'2026-12-31',startTime:'11:00',endTime:'13:00',status:'confirmed',name:'Клиент'},
      {id:'2',locationId:'a',date:'2026-12-31',startTime:'15:00',endTime:'16:00',status:'pending',expiresAt:new Date(now+10000).toISOString()},
      {id:'3',locationId:'a',date:'2026-12-31',startTime:'16:00',endTime:'17:00',status:'pending',expiresAt:new Date(now-1).toISOString()},
      {id:'4',locationId:'b',date:'2026-12-31',startTime:'16:00',endTime:'17:00',status:'confirmed'},
      {id:'5',locationId:'a',date:'2026-12-31',startTime:'17:00',endTime:'18:00',status:'cancelled'}],
    blocks:[{id:'b',locationId:'a',date:'2026-12-31',startTime:'13:00',endTime:'15:00',reason:'Уборка'}]});
  assert.equal(model[0].date,'2026-12-28');assert.equal(model[6].date,'2027-01-03');
  const day=model[3];assert.deepEqual(day.slots.map(s=>s.state),['elapsed','elapsed','confirmed','confirmed','blocked','blocked','pending','free','free','free','free','free']);
  assert.equal(day.freeHours,5);assert.deepEqual(day.events.map(e=>e.id),['1','b','2']);assert.equal(model[4].freeHours,0);
  assert.ok(model[4].slots.every(s=>s.state==='closed'));
  const sunday=ownerWeek({locationId:'a',date:'2027-01-03',now,windows:[],bookings:[],blocks:[]});assert.equal(sunday[0].date,'2026-12-28');
});
test('calendar URL restores only a valid date inside the booking horizon', () => {
  for(const search of ['','?calendar=2026-02-30','?calendar=2026-12-03','?calendar=2027-03-05','?calendar=bad']) assert.equal(calendarDate(search,'2026-12-04','2027-03-04'),'2026-12-04');
  assert.equal(calendarDate('?calendar=2027-01-02','2026-12-04','2027-03-04'),'2027-01-02');
});
