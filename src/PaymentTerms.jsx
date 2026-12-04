import React, { useEffect, useRef, useState } from 'react';
import { api, money } from './lib';
import { ErrorBox, Icon } from './ui';
import './payment-terms.css';

export function PaymentTerms({ token, status }) {
  const [data,setData]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const active=useRef(true),lock=useRef(false);
  async function load(signal) {const result=await api('/bookings/'+token+'/payment',{signal});if(active.current){setData(result);setError('');}}
  useEffect(()=> {active.current=true;const controller=new AbortController();load(controller.signal).catch(e=>{if(!controller.signal.aborted)setError(e.message);});const tick=setInterval(()=>load(controller.signal).catch(()=>{}),30000);return()=>{active.current=false;controller.abort();clearInterval(tick);};},[token,status]);
  async function request() {
    if(lock.current)return;lock.current=true;setBusy(true);setError('');
    try {await api('/bookings/'+token+'/payment',{method:'POST'});await load();}
    catch(e){if(active.current)setError(e.message);}
    finally {lock.current=false;if(active.current)setBusy(false);}
  }
  return <section className="payment-terms"><div className="payment-terms-heading"><Icon name="wallet" size={26} /><div><span className="eyebrow">ПРОЗРАЧНЫЕ УСЛОВИЯ</span><h2>Аренда и оплата</h2></div></div>
    {data&&<div className="payment-amount"><strong>{money(data.amount)}</strong><span>Сумма аренды из вашей заявки</span></div>}
    <p>Оплата согласовывается напрямую с владельцем. Сайт не списывает деньги и не подтверждает банковские переводы.</p>
    {error&&<ErrorBox>{error}</ErrorBox>}
    {data?.mode==='example'?<p className="payment-note">Это образец карточки. Реальная аренда и оплата по нему недоступны.</p>:data?.request?.instructions?<div className="payment-owner-answer"><strong>Условия от владельца</strong><p>{data.request.instructions}</p><small>Сообщение владельца, не подтверждение оплаты. Уточните документ об оплате непосредственно у владельца.</small></div>:data?.request?<p className="payment-requested" role="status"><Icon name="check" size={17} /> Запрос отправлен. Ответ владельца появится здесь автоматически.</p>:status==='confirmed'&&data?<button className="button" disabled={busy} onClick={request}>{busy?'Отправляем запрос…':'Запросить условия оплаты'}</button>:<p className="payment-note">После подтверждения заявки здесь можно будет запросить условия оплаты.</p>}
  </section>;
}
export function OwnerPaymentTerms({ booking, busy, send }) {
  const [instructions,setInstructions]=useState(booking.paymentRequest?.instructions||'');
  if(!booking.paymentRequest)return null;
  return <div className="owner-payment-terms"><h4>Клиент запросил условия оплаты</h4><p>Укажите, когда и каким способом согласовать оплату, где получить подтверждающий документ. Не запрашивайте данные банковской карты.</p>{booking.status==='confirmed'?<><label className="field">Сообщение клиенту<textarea value={instructions} minLength={20} maxLength={1000} onChange={e=>setInstructions(e.target.value)} placeholder="Например: оплата на месте после осмотра студии. Условия и документ согласуем до начала аренды." /></label><button className="button" disabled={busy||instructions.trim().length<20} onClick={()=>send(instructions)}>Отправить условия клиенту</button></>:<p>Заявка закрыта. Новые условия не отправляются.</p>}{booking.paymentRequest.respondedAt&&<small>Условия уже отправлялись. Это не отметка о получении денег.</small>}</div>;
}
