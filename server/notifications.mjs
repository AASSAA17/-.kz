import { randomUUID } from 'node:crypto';

const labels={created:'Заявка получена, ожидайте решения владельца',confirmed:'Бронь подтверждена',rejected:'Заявка отклонена',cancelled:'Заявка отменена',expired:'Время ожидания подтверждения истекло'};
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function notificationMessage(row,site='') {
  const value=JSON.parse(row.payload_json), registered=row.kind==='registered';
  const subject=registered?'Добро пожаловать в Съёмка.kz':labels[row.kind];
  const lines=registered?['Аккаунт создан. Это письмо не подтверждает владение почтой или телефоном.']:[
    value.locationName,`${value.date}, ${value.startTime}–${value.endTime} по Астане`,`${value.totalPrice} ₸ за всю аренду`,`Заявка № ${row.entity_id.slice(0,8)}`];
  if(row.kind==='created')lines.push('Заявка ещё не является подтверждённой бронью.');
  if(site)lines.push(`Сайт: ${site}`);
  lines.push('Статус заявки актуален на момент формирования уведомления. Личная ссылка остаётся на сайте.');
  const text=[subject,...lines].join('\n');
  const html=`<!doctype html><html lang="ru"><meta charset="utf-8"><body><h1>${escape(subject)}</h1>${lines.map(s=>'<p>'+escape(s)+'</p>').join('')}</body></html>`;
  const sms=`Съёмка.kz: бронь ${row.entity_id.slice(0,8)} подтверждена. ${value.date}, ${value.startTime}–${value.endTime}. ${value.totalPrice} ₸.`;
  return {subject,text,html,sms};
}
export function createNotifications({db,now=Date.now,transports={email:false,sms:false,site:''}}) {
  const stamp=()=>new Date(now()).toISOString();let busy=false;
  async function enqueue(tx,entity,kind,channel,recipient,payload) {
    if(!recipient)return;
    await tx.prepare("INSERT INTO notification_outbox(id,event_key,entity_id,kind,channel,recipient,payload_json,status,available_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'queued',?,?,?) ON CONFLICT(event_key) DO NOTHING")
      .run(randomUUID(),`${entity}:${kind}:${channel}`,entity,kind,channel,recipient,JSON.stringify(payload),now(),stamp(),stamp());
  }
  async function registered(tx,id,email){await enqueue(tx,id,'registered','email',email,{});}
  async function booking(tx,id,action) {
    const kind=action==='created'?'created':action==='expired'?'expired':action.split('→')[1];
    if(!labels[kind])return;
    const row=await tx.prepare('SELECT b.*,c.email,c.sms_opt_in,l.owner_id,l.data_json FROM bookings b LEFT JOIN booking_contacts c ON c.booking_id=b.id JOIN listings l ON l.id=b.location_id WHERE b.id=?').get(id);
    // Sample cards cannot produce a real studio confirmation by notification.
    if(!row?.owner_id)return;
    const payload={locationName:JSON.parse(row.data_json).name,date:row.date,startTime:row.start_time,endTime:row.end_time,totalPrice:row.total_price};
    await enqueue(tx,id,kind,'email',row.email,payload);
    if(kind==='confirmed'&&Number(row.sms_opt_in)===1)await enqueue(tx,id,kind,'sms',row.phone,payload);
  }
  async function current(row) {
    if(Date.parse(row.created_at)<now()-86400000)return false;
    if(row.kind==='registered')return Boolean(await db.prepare('SELECT id FROM users WHERE id=?').get(row.entity_id));
    const booking=await db.prepare('SELECT status,expires_at FROM bookings WHERE id=?').get(row.entity_id);
    return booking&&booking.status===(row.kind==='created'?'pending':row.kind)&&!(booking.status==='pending'&&Date.parse(booking.expires_at)<=now());
  }
  async function process(limit=5) {
    if(busy)return;busy=true;
    try {
      for(let i=0;i<Math.min(limit,20);i++) {
        const row=await db.transaction(async tx=>{
          await tx.prepare("UPDATE notification_outbox SET status='uncertain',error_code='WORKER_INTERRUPTED',locked_by=NULL,locked_until=NULL,updated_at=? WHERE status='processing' AND locked_until<=?").run(stamp(),now());
          const channels=['email','sms'].filter(c=>transports[c]);if(!channels.length)return null;
          const next=await tx.prepare(`SELECT * FROM notification_outbox WHERE status='queued' AND available_at<=? AND channel IN (${channels.map(()=>'?').join(',')}) ORDER BY available_at,created_at,id LIMIT 1`).get(now(),...channels);
          if(!next)return null;
          const owner=randomUUID();await tx.prepare("UPDATE notification_outbox SET status='processing',attempts=attempts+1,locked_by=?,locked_until=?,updated_at=? WHERE id=?").run(owner,now()+120000,stamp(),next.id);
          return {...next,locked_by:owner,attempts:Number(next.attempts)+1};
        },['notifications:claim']);
        if(!row)break;
        let status='accepted',code='',provider='';
        if(!await current(row))status='superseded';
        else {
          try {provider=await transports.send(row,notificationMessage(row,transports.site));}
          catch(e) {status=e.uncertain?'uncertain':e.retry&&row.attempts<5?'queued':'failed';code=/^[A-Z0-9_]{1,60}$/.test(e.code||'')?e.code:'SEND_FAILED';}
        }
        await db.prepare("UPDATE notification_outbox SET status=?,error_code=?,provider_id=?,available_at=?,locked_by=NULL,locked_until=NULL,updated_at=? WHERE id=? AND status='processing' AND locked_by=?")
          .run(status,code,provider,now()+Math.min(3600000,60000*2**(row.attempts-1)),stamp(),row.id,row.locked_by);
      }
    } finally {busy=false;}
  }
  const mask=value=>value.includes('@')?value.replace(/^(.).*(@.*)$/,'$1***$2'):value.slice(0,2)+'***'+value.slice(-4);
  async function list(entity){return (await db.prepare(`SELECT id,entity_id,kind,channel,recipient,status,attempts,error_code,created_at,updated_at FROM notification_outbox ${entity?'WHERE entity_id=?':''} ORDER BY created_at DESC,id DESC LIMIT 100`).all(...(entity?[entity]:[]))).map(r=>({...r,recipient:mask(r.recipient),attempts:Number(r.attempts)}));}
  return {registered,booking,process,list,config:{email:Boolean(transports.email),sms:Boolean(transports.sms)},close:()=>transports.close?.()};
}
