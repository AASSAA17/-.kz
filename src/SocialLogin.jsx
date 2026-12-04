import React, { useEffect, useState } from 'react';
import { api, navigate } from './lib';
import { ErrorBox, Link, Loading } from './ui';
import './social-login.css';

export function SocialButtons({ providers = [], link = false }) {
  const [busy,setBusy]=useState(''),[error,setError]=useState('');
  async function start(id) {
    if(busy) return;setBusy(id);setError('');
    try { const data=await api('/auth/oauth/'+id+'/start',{method:'POST',body:JSON.stringify({link,returnTo:new URLSearchParams(window.location.search).get('returnTo')})});window.location.assign(data.authorizationUrl); }
    catch(e) {setError(e.message);setBusy('');}
  }
  return <div className="social-login">
    <div className="social-buttons">{providers.map(p=><button type="button" key={p.id} className={'social-provider social-'+p.id} disabled={!p.enabled||p.connected||Boolean(busy)} onClick={()=>start(p.id)}><span className="social-provider-mark" aria-hidden="true">{p.id==='google'?'G':p.id==='github'?'GH':'Я'}</span><span>{busy===p.id?'Открываем сервис…':p.name}</span><small>{p.connected?'Подключён':!p.enabled?'Недоступен':''}</small></button>)}</div>
    {providers.length>0&&!providers.some(p=>p.enabled)&&<p className="social-unavailable">Вход через сервисы пока недоступен. Воспользуйтесь другим способом входа.</p>}
    {error&&<ErrorBox>{error}</ErrorBox>}
  </div>;
}
export function SocialConnections() {
  const [providers,setProviders]=useState(null),[error,setError]=useState('');
  useEffect(()=> {const controller=new AbortController();api('/auth/oauth/connections',{signal:controller.signal}).then(d=>setProviders(d.providers)).catch(e=>{if(!controller.signal.aborted)setError(e.message);});return()=>controller.abort();},[]);
  return <section className="social-connections"><h2>Способы входа</h2><p>Подключите сервис к своему аккаунту. Совпадения email недостаточно для объединения аккаунтов.</p>{new URLSearchParams(window.location.search).get('oauth')==='linked'&&<p role="status" className="success">Сервис подключён к вашему аккаунту.</p>}{error?<ErrorBox>{error}</ErrorBox>:providers?<SocialButtons providers={providers} link />:<Loading />}</section>;
}
export function CompleteSocialAccount() {
  const [enrollment,setEnrollment]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  useEffect(()=> {const controller=new AbortController();api('/auth/oauth/enrollment',{signal:controller.signal}).then(setEnrollment).catch(e=>{if(!controller.signal.aborted)setError(e.message);});return()=>controller.abort();},[]);
  async function complete(e) {
    e.preventDefault();if(busy)return;setBusy(true);setError('');const data=Object.fromEntries(new FormData(e.currentTarget));
    try {const result=await api('/auth/oauth/enrollment',{method:'POST',body:JSON.stringify({...data,consent:data.consent==='on'})});navigate(result.returnTo);}
    catch(e){setError(e.message);setBusy(false);}
  }
  return <section className="login-section section"><div className="login-card"><span className="eyebrow">ЕЩЁ ОДИН ШАГ</span><h1>Познакомимся?</h1><p>Сервис подтвердил ваш вход. Добавьте контакт для работы с заявками. Телефон на этом шаге не подтверждается по SMS.</p>{error&&<ErrorBox>{error}</ErrorBox>}{!enrollment?!error&&<Loading />:<form onSubmit={complete}>
    <label className="field">Email<input value={enrollment.email} readOnly type="email" /></label><label className="field">Имя<input name="firstName" defaultValue={enrollment.firstName} minLength={2} maxLength={60} required autoComplete="given-name" /></label><label className="field">Фамилия (необязательно)<input name="lastName" defaultValue={enrollment.lastName} maxLength={60} autoComplete="family-name" /></label><label className="field">Телефон Казахстана<input name="phone" type="tel" placeholder="+7 700 000 00 00" maxLength={25} required autoComplete="tel" /></label><label className="check"><input name="consent" type="checkbox" required /> Разрешаю создать аккаунт и сохранить эти данные для работы с моими заявками.</label><button className="button primary full" disabled={busy}>{busy?'Создаём аккаунт…':'Завершить регистрацию'}</button>
    </form>}<Link to="/login">Вернуться ко входу</Link></div></section>;
}
