import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { input } from './helpers.mjs';
import { exerciseConversation } from './conversation-checks.mjs';
import { exerciseSchedule } from './schedule-checks.mjs';
import { exerciseNotifications } from './notification-checks.mjs';

export const listingInput = (overrides = {}) => ({ name: 'Тестовая студия пилота', type: 'Студия', address: 'Астана, учебный адрес для автотеста', description: 'Изолированная тестовая карточка. Не является реальной площадкой и не публикуется на пользовательском стенде.', price: 14000, capacity: 4, area: 40, photos: ['https://example.test/owner-photo.jpg'], quiet: 'unknown', video: '', amenities: 'Wi-Fi\nГримёрная', included: 'Свет\nСтулья', rules: 'Учебная проверка. Сменная обувь обязательна.', ...overrides });
export async function ownerAccount(f, n = 1) {
  const password = 'Test-owner-only-2026!';
  const email = `owner-pilot-${n}@example.test`;
  const registered = await f.api('/api/auth/register', { method: 'POST', body: { firstName: 'Учебный', lastName: 'Владелец', email, phone: `+7700998800${n}`, password, passwordRepeat: password, consent: true } });
  assert.equal(registered.status,201);
  assert.equal((await f.api('/api/auth/verify-phone', { method:'POST', body: { email, code: registered.data.devCode } })).status,200);
  const logged = await f.api('/api/auth/login', { method:'POST', body: { email, password } }); assert.equal(logged.status,200);
  const cookie = logged.headers.get('set-cookie').split(';')[0];
  return { cookie, email, password };
}
export async function exerciseMarketplace(t, a, b = a) {
  const first = await ownerAccount(a,1), second = await ownerAccount(a,2); const cookie = first.cookie, other = second.cookie;
  const admin = await a.login(); const date = '2026-10-03'; let id, booking;
  const mutate = (path, method, body, who = cookie, instance = a) => instance.api(path, { method, body, cookie: who });
  await t.test('owner enrollment, scoped draft, truthful moderation and durable DB catalog', async () => {
    assert.equal((await a.api('/api/owner/dashboard')).status,401);
    assert.equal((await a.api('/api/owner/dashboard',{cookie})).status,403);
    for (const who of [cookie,other]) assert.equal((await mutate('/api/owner/enroll','POST',{businessName:'Тестовое ИП, не реальный владелец',businessType:'ip',accept:true},who)).status,200);
    const created = await mutate('/api/owner/locations','POST',listingInput()); assert.equal(created.status,201); id=created.data.location.id;
    assert.ok(!(await a.api('/api/locations')).data.locations.some(l => l.id===id));
    assert.equal((await a.api('/api/owner/dashboard',{cookie:other})).data.locations.length,0);
    assert.equal((await mutate(`/api/owner/locations/${id}`,'PATCH',listingInput(),other)).status,404);
    assert.equal((await mutate(`/api/owner/locations/${id}/submit`,'POST',{},other)).status,404);
    assert.equal((await mutate(`/api/owner/locations/${id}/submit`,'POST',{})).status,200);
    assert.equal((await mutate('/api/admin/locations/'+id,'PATCH',{status:'published'},cookie)).status,401);
    assert.equal((await mutate('/api/admin/locations/'+id,'PATCH',{status:'published'},admin)).status,200);
    const loc = (await b.api('/api/locations')).data.locations.find(l=>l.id===id); assert.equal(loc.price,14000); assert.equal(loc.quiet,'unknown'); assert.equal(loc.demo,false); assert.ok(!('ownerId' in loc));
    assert.equal((await b.api(`/api/locations/${id}/availability?date=${date}&duration=2`)).data.slots.filter(s=>s.available).length,0);
    await a.restart(); assert.equal((await a.api('/api/owner/dashboard',{cookie})).data.locations[0].id,id);
  });
  await t.test('owner-opened shifts, hard budget, quiet uncertainty and atomic external block race', async () => {
    assert.equal((await mutate(`/api/owner/locations/${id}/schedule`,'PUT',{date,startTime:'10:00',endTime:'16:00'},other)).status,404);
    assert.equal((await mutate(`/api/owner/locations/${id}/schedule`,'PUT',{date,startTime:'10:00',endTime:'16:00'})).status,200);
    const daily=await b.api(`/api/locations/${id}/availability?date=${date}&duration=2`); assert.deepEqual(daily.data.slots.filter(s=>s.available).map(s=>s.time),['10:00','11:00','12:00','13:00','14:00']);
    assert.equal((await a.book(input({locationId:id,date,startTime:'09:00'}))).status,409);
    const brief=await a.api(`/api/brief?date=${date}&duration=2&crew=4&budget=30000&quiet=true`); const found=brief.data.locations.find(l=>l.id===id); assert.equal(found.total,28000); assert.equal(found.exact,false); assert.ok(found.compromises.includes('Тишина не подтверждена владельцем')); assert.ok(brief.data.locations.length<=3);
    const expensive=await a.api(`/api/brief?date=${date}&duration=2&crew=4&budget=27000`); assert.equal(expensive.data.locations.find(l=>l.id===id).exact,false);
    assert.equal((await a.api(`/api/brief?date=${date}&duration=2&crew=5&budget=30000`)).data.locations.length,0);
    const responses=await Promise.all([a.book(input({locationId:id,date,startTime:'10:00'})),mutate('/api/owner/blocks','POST',{locationId:id,date,startTime:'10:00',duration:2,reason:'Бронь из другого канала'},cookie,b)]);
    assert.deepEqual(responses.map(r=>r.status).sort(),[201,409]);
    if(responses[0].status===201) await a.api('/api/bookings/'+responses[0].data.booking.publicToken+'/cancel',{method:'POST',body:{confirm:true}});
    else { const dashboard=await a.api('/api/owner/dashboard',{cookie}); await mutate('/api/owner/blocks/'+dashboard.data.blocks[0].id,'DELETE'); }
    const made=await b.book(input({locationId:id,date,startTime:'10:00'})); assert.equal(made.status,201); booking=made.data.booking;
    assert.equal(booking.totalPrice,28000); assert.equal(booking.locationName,'Тестовая студия пилота');
  });
  await t.test('private owner inbox and confirmation, calendar constraints and client status survive restart', async () => {
    assert.equal((await mutate('/api/owner/bookings/'+booking.id,'PATCH',{status:'confirmed'},other)).status,404);
    assert.equal((await mutate(`/api/owner/locations/${id}/schedule`,'PUT',{date,startTime:'12:00',endTime:'16:00'})).status,409);
    assert.equal((await mutate(`/api/owner/locations/${id}/schedule/${date}`,'DELETE')).status,409);
    const inbox=await a.api('/api/owner/dashboard',{cookie}); assert.ok(inbox.data.bookings.length>=1); assert.ok(inbox.data.bookings.every(x=>x.locationId===id)); assert.ok(inbox.data.bookings.find(x=>x.id===booking.id).phone);
    assert.equal((await a.api('/api/owner/dashboard',{cookie:other})).data.bookings.length,0);
    const paymentPath='/api/bookings/'+booking.publicToken+'/payment';
    assert.equal((await a.api(paymentPath,{method:'POST'})).status,409);
    assert.equal((await mutate('/api/owner/bookings/'+booking.id,'PATCH',{status:'confirmed'})).status,200);
    const requested=await a.api(paymentPath,{method:'POST'});assert.equal(requested.status,200);assert.equal(requested.data.onlineEnabled,false);assert.equal(requested.data.amount,28000);
    assert.equal((await b.api(paymentPath,{method:'POST'})).status,200);
    const ownerPayment='/api/owner/bookings/'+booking.id+'/payment', instructions='Оплата на месте. Способ и подтверждающий документ согласуем до начала аренды.';
    assert.equal((await mutate(ownerPayment,'POST',{instructions},other)).status,404);
    assert.equal((await mutate(ownerPayment,'POST',{instructions})).status,200);
    const privateView=await b.api(paymentPath);assert.equal(privateView.data.request.instructions,instructions);assert.equal(privateView.data.bookingStatus,'confirmed');
    assert.equal((await a.api('/api/owner/dashboard',{cookie})).data.bookings.find(x=>x.id===booking.id).paymentRequest.instructions,instructions);
    assert.equal(Number((await a.app.db.prepare("SELECT COUNT(*) AS count FROM audit WHERE entity_id=? AND action='payment_terms_requested'").get(booking.id)).count),1);
    assert.ok(!(await a.api('/api/locations')).data.locations.some(l=>JSON.stringify(l).includes(instructions)));

    await a.restart(); assert.equal((await b.api('/api/bookings/'+booking.publicToken)).data.booking.status,'confirmed');
    assert.equal((await mutate('/api/owner/blocks','POST',{locationId:id,date,startTime:'10:00',duration:1,reason:'Недопустимое пересечение'})).status,409);
    assert.equal((await mutate('/api/owner/bookings/'+booking.id,'PATCH',{status:'cancelled',reason:''})).status,400);
  });
  await t.test('private conversation, unread receipts, idempotent delivery and history across instances', async () => {
    await exerciseConversation(a, b, booking, cookie, other);
  });
  await t.test('weekly schedule batches preserve active bookings and blocks and serialize across instances', async () => {
    await exerciseSchedule(a,b,id,cookie,other,booking);
  });
  await t.test('email and consented confirmation SMS are durable, scoped and safe across concurrent workers', async () => {
    await exerciseNotifications(a,b,id,cookie);
  });
  await t.test('editing published price requires moderation again, old total remains fixed and schedules are not invented', async () => {
    assert.equal((await mutate('/api/owner/locations/'+id,'PATCH',listingInput({price:16000,quiet:'confirmed'}))).status,200);
    assert.ok(!(await a.api('/api/locations')).data.locations.some(l=>l.id===id));
    assert.equal((await a.api('/api/bookings/'+booking.publicToken)).data.booking.totalPrice,28000);
    const overview=(await a.api(`/api/admin/overview?date=${date}`,{cookie:admin})).data;
    const row=overview.locations.find(l=>l.id===id); assert.equal(row.schedule[0].slots.find(s=>s.time==='09:00').state,'closed'); assert.equal(row.schedule[0].slots.find(s=>s.time==='10:00').state,'confirmed');
    assert.equal((await mutate('/api/owner/locations/'+id+'/submit','POST',{})).status,200);
    assert.equal((await mutate('/api/admin/locations/'+id,'PATCH',{status:'published'},admin)).status,200);
    const exact=await a.api(`/api/brief?date=${date}&duration=2&crew=4&budget=33000&quiet=true&time=14:00`); assert.equal(exact.data.locations[0].exact,true); assert.equal(exact.data.locations[0].total,32000);
    assert.equal((await a.book(input({locationId:id,date,startTime:'14:00',expectedTotal:28000}))).data.code,'PRICE_CHANGED');
    assert.equal((await a.book(input({locationId:id,date,startTime:'14:00',expectedTotal:32000}))).status,201);
    assert.equal((await a.api(`/api/locations/week?date=${date}&duration=2&locations=${id}`)).data.locations[0].schedule[1].times.length,0);
    for(const changes of [{photos:['javascript:alert(1)']},{photos:['http://example.test/1.jpg']},{price:-1},{quiet:'verified-by-platform'},{capacity:0}]) assert.equal((await mutate('/api/owner/locations','POST',listingInput(changes))).status,400);
    assert.equal((await a.api('/api/owner/locations',{method:'POST',body:listingInput(),cookie,headers:{Origin:'https://other.example'}})).status,403);
  });
}
