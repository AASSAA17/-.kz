// Coordination only: no bank integration, collection of funds or payment confirmation.
export function createPaymentRequests({db,now,fail,send,jsonBody,textField,requireUser,inventoryKey,audit}) {
  const view=row=>row ? {requestedAt:row.requested_at,instructions:row.instructions,respondedAt:row.responded_at} : null;
  async function handle(req,res,path,method) {
    const client=path.match(/^\/api\/bookings\/([a-f0-9]{48})\/payment$/);
    if(client&&['GET','POST'].includes(method)) {
      const booking=await db.prepare('SELECT b.*,l.owner_id FROM bookings b JOIN listings l ON l.id=b.location_id WHERE b.public_token=?').get(client[1]);
      if(!booking) fail(404,'Заявка не найдена.','BOOKING_NOT_FOUND');
      if(method==='POST') {
        if(!booking.owner_id) fail(409,'Образец карточки не является предложением реальной аренды.','EXAMPLE_LOCATION');
        await db.transaction(async tx=> {
          const current=await tx.prepare('SELECT status FROM bookings WHERE id=?').get(booking.id);
          if(current.status!=='confirmed') fail(409,'Запросить условия оплаты можно после подтверждения заявки.','BOOKING_NOT_CONFIRMED');
          const result=await tx.prepare('INSERT INTO payment_requests(booking_id,requested_at) VALUES(?,?) ON CONFLICT(booking_id) DO NOTHING').run(booking.id,new Date(now()).toISOString());
          if(result.changes) await audit(tx,booking.id,'payment_terms_requested','Клиент запросил условия оплаты у владельца; перевод не выполнялся');
        },[inventoryKey(booking.location_id,booking.date)]);
      }
      const request=await db.prepare('SELECT * FROM payment_requests WHERE booking_id=?').get(booking.id);
      send(res,200,{mode:booking.owner_id?'direct_owner':'example',onlineEnabled:false,amount:booking.total_price,currency:'KZT',bookingStatus:booking.status,request:view(request)});return true;
    }
    const owner=path.match(/^\/api\/owner\/bookings\/([a-f0-9-]{36})\/payment$/);
    if(owner&&method==='POST') {
      const user=await requireUser(req);
      if(user.role!=='studio_owner') fail(403,'Войдите как владелец площадки.','OWNER_REQUIRED');
      const booking=await db.prepare('SELECT b.* FROM bookings b JOIN listings l ON l.id=b.location_id WHERE b.id=? AND l.owner_id=?').get(owner[1],user.id);
      if(!booking) fail(404,'Заявка не найдена в вашем кабинете.','BOOKING_NOT_FOUND');
      const body=await jsonBody(req),instructions=textField(body.instructions,'Условия оплаты',{min:20,max:1000});
      await db.transaction(async tx=> {
        const current=await tx.prepare('SELECT status FROM bookings WHERE id=?').get(booking.id);
        if(current.status!=='confirmed') fail(409,'Заявка больше не подтверждена.','BOOKING_NOT_CONFIRMED');
        const request=await tx.prepare('SELECT booking_id FROM payment_requests WHERE booking_id=?').get(booking.id);
        if(!request) fail(409,'Клиент ещё не запрашивал условия оплаты.','PAYMENT_REQUEST_REQUIRED');
        await tx.prepare('UPDATE payment_requests SET instructions=?,responded_at=? WHERE booking_id=?').run(instructions,new Date(now()).toISOString(),booking.id);
        await audit(tx,booking.id,'payment_terms_sent','Владелец отправил условия оплаты. Получение денег не подтверждалось');
      },[inventoryKey(booking.location_id,booking.date)]);
      send(res,200,{ok:true});return true;
    }
    return false;
  }
  return {handle};
}
