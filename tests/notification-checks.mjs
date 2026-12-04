import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { AT,input } from './helpers.mjs';
import { createNotifications } from '../server/notifications.mjs';
import { SendFailure } from '../server/notification-transports.mjs';

export async function exerciseNotifications(a,b,id,cookie) {
  const payload=input({locationId:id,date:'2026-10-20',email:'customer@example.test',smsNotify:true});
  const schedule=async date=>{assert.equal((await a.api(`/api/owner/locations/${id}/schedule`,{method:'PUT',cookie,body:{date,startTime:'09:00',endTime:'21:00'}})).status,200);};
  await schedule(payload.date);
  const key=randomUUID(),made=await a.book(payload,key);assert.equal(made.status,201);const booking=made.data.booking;
  assert.equal((await b.book(payload,key)).status,200);
  assert.equal((await b.book({...payload,smsNotify:false},key)).status,409);
  assert.equal((await a.book({...payload,email:'bad-address',startTime:'14:00'})).status,400);
  assert.equal((await a.book({...payload,smsNotify:'yes',startTime:'14:00'})).status,400);
  const rows=async target=>(await a.app.db.prepare('SELECT * FROM notification_outbox WHERE entity_id=? ORDER BY kind,channel').all(target));
  assert.equal((await rows(booking.id)).length,1);assert.equal((await rows(booking.id))[0].channel,'email');
  assert.equal((await a.api('/api/admin/notifications')).status,401);
  const view=(await a.api('/api/bookings/'+booking.publicToken+'/notifications')).data;
  assert.equal(view.config.email,false);assert.equal(view.messages.length,1);assert.equal(view.messages[0].recipient,'c***@example.test');
  assert.ok(!JSON.stringify(view).includes('payload_json'));assert.ok(!JSON.stringify(view).includes('customer@'));
  assert.equal((await a.api('/api/bookings/'+'f'.repeat(48)+'/notifications')).status,404);
  await a.app.notifications.process();assert.equal((await rows(booking.id))[0].attempts,0);
  let clock=AT,failOnce=true;const sent=[];
  const transport={email:true,sms:true,site:'https://example.test',send:async(row,message)=>{
    if(row.channel==='email'&&row.kind==='confirmed'&&failOnce){failOnce=false;throw new SendFailure('SMTP_450',{retry:true});}
    assert.ok(!message.text.includes(booking.publicToken));assert.ok(!message.text.includes('Test-owner-only'));sent.push({id:row.id,kind:row.kind,channel:row.channel,text:message.text});return 'accepted-'+row.id;
  }};
  const first=createNotifications({db:a.app.db,now:()=>clock,transports:transport});
  const second=createNotifications({db:b.app.db,now:()=>clock,transports:transport});
  await Promise.all([first.process(20),second.process(20)]);
  assert.equal((await rows(booking.id))[0].status,'accepted');
  assert.equal(sent.filter(m=>m.kind==='created').length,1);
  assert.ok(sent.some(m=>m.kind==='registered'));
  assert.equal((await a.api('/api/owner/bookings/'+booking.id,{method:'PATCH',cookie,body:{status:'confirmed'}})).status,200);
  await Promise.all([first.process(20),second.process(20)]);
  const confirmed=(await rows(booking.id)).filter(row=>row.kind==='confirmed');assert.equal(confirmed.length,2);
  assert.equal(confirmed.find(row=>row.channel==='sms').status,'accepted');assert.equal(confirmed.find(row=>row.channel==='email').status,'queued');
  await a.restart();clock+=61000;
  const restarted=createNotifications({db:a.app.db,now:()=>clock,transports:transport});await restarted.process(20);
  assert.ok((await rows(booking.id)).every(row=>row.status==='accepted'));
  assert.equal((await rows(booking.id)).find(row=>row.kind==='confirmed'&&row.channel==='email').attempts,2);
  assert.equal(new Set(sent.map(m=>m.id)).size,sent.length,'two workers accept each event once');
  await schedule('2026-10-21');
  const other=await a.book({...payload,date:'2026-10-21',smsNotify:false});assert.equal(other.status,201);
  await a.api('/api/owner/bookings/'+other.data.booking.id,{method:'PATCH',cookie,body:{status:'confirmed'}});
  let attempts=0;
  const ambiguous=createNotifications({db:a.app.db,now:()=>clock,transports:{email:true,send:async()=>{attempts++;throw new SendFailure('SMTP_UNKNOWN',{uncertain:true});}}});
  await ambiguous.process(20);await ambiguous.process(20);
  const uncertain=await rows(other.data.booking.id);assert.equal(uncertain.find(r=>r.kind==='created').status,'superseded');assert.equal(uncertain.find(r=>r.kind==='confirmed').status,'uncertain');assert.equal(attempts,1);
  const row=uncertain.find(r=>r.kind==='confirmed');
  await a.app.db.prepare("UPDATE notification_outbox SET status='processing',locked_until=?,locked_by='interrupted' WHERE id=?").run(clock-1,row.id);
  await ambiguous.process();assert.equal((await rows(other.data.booking.id)).find(r=>r.id===row.id).error_code,'WORKER_INTERRUPTED');assert.equal(attempts,1);
  const old=await a.app.db.prepare("SELECT id FROM notification_outbox WHERE kind='registered' LIMIT 1").get();
  await a.app.db.prepare("UPDATE notification_outbox SET status='queued',available_at=0 WHERE id=?").run(old.id);
  clock=AT+86400001;await ambiguous.process(20);
  assert.equal((await a.app.db.prepare('SELECT status FROM notification_outbox WHERE id=?').get(old.id)).status,'superseded');
}
