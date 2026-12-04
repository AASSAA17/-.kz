import React, { useEffect, useState } from 'react';
import { api,astanaDate,dateLabel,locationImage,money } from './lib';
import { ErrorBox,Icon,Link } from './ui';
import { savedSettings,savedPath,savedFit } from './saved-spaces.mjs';
import { validBookingDate } from './booking-flow.mjs';
import { COMPARE_LIMIT } from './comparison.mjs';
import './saved-spaces.css';

export default function SavedSpaces({ locations,loading,error,retry,saved,notes,note,toggleSaved,selected,toggleCompare,temporary }) {
  const read = () => savedSettings(window.location.search,astanaDate(),astanaDate(90),astanaDate(1));
  const [settings,setSettings] = useState(read), [response,setResponse] = useState(null), [refresh,setRefresh] = useState(0);
  const [shared,setShared] = useState(null), [removed,setRemoved] = useState(null);
  const dateValid=validBookingDate(settings.date,astanaDate(),astanaDate(90));
  const ids=settings.shared?settings.ids:saved;
  const items=ids.map(id=>locations.find(l=>l.id===id)).filter(Boolean), missing=ids.length-items.length;
  const query=new URLSearchParams({date:settings.date,duration:settings.duration}).toString();
  const current=response?.query===query&&response.refresh===refresh?response:null;
  const times=new Map(current?.data?.locations.map(l=>[l.id,l.times]) || []);
  const rows=items.map(l=>({...l,...savedFit(l,settings,times.get(l.id)),times:times.get(l.id)}));
  const visible=settings.fits&&current?.data?rows.filter(l=>l.fits):rows;
  useEffect(()=>{
    if(!dateValid || !items.length) return;
    const controller=new AbortController();
    api('/locations/availability?'+query,{signal:controller.signal})
      .then(data=>{if(!controller.signal.aborted)setResponse({query,refresh,data,checkedAt:new Date().toISOString()});})
      .catch(e=>{if(!controller.signal.aborted)setResponse({query,refresh,error:e.message});});
    return()=>controller.abort();
  },[query,refresh,dateValid,items.length]);
  useEffect(()=>{window.history.replaceState(window.history.state,'',savedPath(settings,settings.shared?settings.ids:undefined));},[settings]);
  useEffect(()=>{const restore=()=>{setSettings(read());setShared(null);setRemoved(null);};window.addEventListener('popstate',restore);return()=>window.removeEventListener('popstate',restore);},[]);
  const update=(key,value)=>{setSettings(old=>({...old,[key]:value}));setShared(null);};
  const publicPath=savedPath(settings,items.map(l=>l.id));
  async function share(){try{await navigator.clipboard.writeText(window.location.origin+publicPath);setShared({path:publicPath,copied:true});}catch{setShared({path:publicPath,copied:false});}}
  function favorite(item){setRemoved(!settings.shared&&saved.includes(item.id)?item:null);toggleSaved(item.id);}
  function detailPath(id,time){const p=new URLSearchParams({date:settings.date,duration:settings.duration,crew:settings.crew,budget:settings.budget});if(time)p.set('time',time);return '/locations/'+id+'?'+p;}
  return <section className="saved-page section">
    <header className="saved-heading"><div><Link to="/#locations" className="back-link"><Icon name="left" size={16}/>К каталогу</Link><h1>{settings.shared?'Подборка по ссылке':'Моя подборка'}</h1><p>Сохраните площадки, уточните условия и выберите свободное время.</p></div><div><Icon name="heart" size={28}/><strong>{items.length}</strong><span>сохранено в подборке</span></div></header>
    {settings.shared&&<p className="saved-shared-note">Вы открыли подборку по ссылке. Сердечко добавляет площадку в ваше избранное. <Link to="/saved">Моё избранное</Link></p>}
    <p className="saved-privacy">{temporary?'Браузер не разрешил сохранение: избранное и заметки доступны только до закрытия страницы.':'Избранное и личные заметки хранятся только в этом браузере.'} По ссылке передаются площадки и условия поиска, без заметок.</p>
    {items.length > 0 && <><div className="saved-conditions" aria-label="Условия съёмки"><label>Дата съёмки<input type="date" min={astanaDate()} max={astanaDate(90)} required value={settings.date} aria-invalid={!dateValid} onChange={e=>update('date',e.target.value)}/></label><label>Длительность<select value={settings.duration} onChange={e=>update('duration',Number(e.target.value))}>{[1,2,3,4,5,6,7,8].map(n=><option key={n} value={n}>{n} ч</option>)}</select></label><label>Участников<select value={settings.crew} onChange={e=>update('crew',Number(e.target.value))}>{Array.from({length:25},(_,i)=>i+1).map(n=><option key={n} value={n}>{n} чел.</option>)}</select></label><label>Бюджет всей аренды<select value={settings.budget} onChange={e=>update('budget',Number(e.target.value))}><option value={0}>Без ограничения</option>{[...new Set([15000,25000,40000,80000,150000,settings.budget].filter(Boolean))].sort((a,b)=>a-b).map(n=><option key={n} value={n}>{money(n)}</option>)}</select></label></div>
    {!dateValid&&<ErrorBox>Выберите дату от сегодняшнего дня до 90 дней вперёд.</ErrorBox>}
    <div className="saved-toolbar"><label><input type="checkbox" checked={settings.fits} disabled={!dateValid||!current?.data} onChange={e=>update('fits',e.target.checked)}/>Только подходящие варианты</label><div><button type="button" className="button" disabled={!dateValid||!items.length} onClick={()=>setRefresh(v=>v+1)}><Icon name="refresh"/>Проверить время</button><button type="button" className="button" disabled={!dateValid||!items.length} onClick={share}><Icon name="share"/>{shared?.path===publicPath&&shared.copied?'Ссылка скопирована':'Поделиться подборкой'}</button></div></div>
    {shared?.path===publicPath&&!shared.copied&&<label className="saved-copy">Скопируйте ссылку<input readOnly value={window.location.origin+publicPath} onFocus={e=>e.target.select()}/></label>}
    <div className="saved-results" role="status">{dateValid&&!current?'Проверяем свободные часы…':current?.data?`Подходят по дате, бюджету и команде: ${rows.filter(l=>l.fits).length} из ${rows.length}. Проверено ${new Date(current.checkedAt).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Almaty'})} по Астане.`:'Выберите условия съёмки.'}</div>
    </>}
    {removed&&!saved.includes(removed.id)&&<div className="saved-undo" role="status"><span>{removed.name} убрана из избранного.</span><button type="button" className="text-link" onClick={()=>{toggleSaved(removed.id);setRemoved(null);}}>Вернуть площадку</button></div>}
    {error?<><ErrorBox>{error}</ErrorBox><button type="button" className="button" onClick={retry}>Загрузить площадки снова</button></>:loading&&!locations.length?<div className="saved-skeleton" role="status" aria-label="Загружаем подборку">{[1,2,3].map(n=><span key={n}/>)}</div>:<>
      {missing>0&&<p className="saved-shared-note">Сейчас недоступно карточек: {missing}. Они могут быть сняты с публикации и не участвуют в проверке или общей ссылке.</p>}
      {current?.error&&<div className="saved-fetch-error"><ErrorBox>{current.error}</ErrorBox><button type="button" className="button" onClick={()=>setRefresh(v=>v+1)}>Повторить проверку времени</button></div>}
      <h2 tabIndex={-1} className="sr-only">Площадки в подборке</h2>
      {visible.length?<div className="saved-list">{visible.map((item,index)=><article className="saved-item" key={item.id}>
        <Link className="saved-photo" to={detailPath(item.id)}><img src={locationImage(item)} alt={item.name} loading={index?'lazy':'eager'} width="640" height="480"/></Link>
        <div className="saved-item-main"><div className="saved-item-title"><div><span className="saved-kind">{item.type}{item.demo?', образец карточки':''}</span><h3><Link to={detailPath(item.id)}>{item.name}</Link></h3></div><button type="button" className="saved-heart" aria-label={'Избранное: '+item.name} aria-pressed={saved.includes(item.id)} onClick={()=>favorite(item)}><Icon name="heart"/></button></div>
          <p className="saved-specs">{item.area} м², до {item.capacity} человек. {item.quiet==='confirmed'?'Тишина подтверждена владельцем':item.quiet==='no'?'Возможен шум':'Тишина не подтверждена владельцем'}.</p>
          <div className="saved-price"><strong>{money(item.total)}</strong><span>за {settings.duration} ч аренды</span></div>
          {item.reasons.length>0&&<ul className="saved-reasons">{item.reasons.map(reason=><li key={reason}>{reason}</li>)}</ul>}
          <div className="saved-times"><strong>{dateValid?dateLabel(settings.date):'Уточните дату'}</strong>{!dateValid?<p>Выберите дату выше, чтобы проверить время.</p>:!current?<p role="status">Проверяем расписание…</p>:current.error?<p>Доступность сейчас не подтверждена.</p>:item.times?.length?<><p>Свободное начало, время Астаны. Доступность проверим заново при отправке заявки.</p><div>{item.times.slice(0,5).map(time=><Link to={detailPath(item.id,time)} key={time} className="saved-time">{time}<Icon name="arrow" size={15}/></Link>)}{item.times.length>5&&<Link className="text-link" to={detailPath(item.id)}>Все часы ({item.times.length})</Link>}</div></>:<p>На эту дату свободных интервалов нет.</p>}</div>
          <div className="saved-item-actions"><Link className="text-link" to={detailPath(item.id)}>Фото и условия<Icon name="arrow" size={16}/></Link><button type="button" className="button" aria-pressed={selected.includes(item.id)} disabled={!selected.includes(item.id)&&selected.length>=COMPARE_LIMIT} onClick={()=>toggleCompare(item.id)}><Icon name={selected.includes(item.id)?'check':'compare'}/>{selected.includes(item.id)?'В сравнении':'Сравнить'}</button></div>
        </div><div className="saved-note"><label htmlFor={'note-'+item.id}>Личная заметка</label><textarea id={'note-'+item.id} rows={4} maxLength={500} value={notes[item.id]||''} disabled={!saved.includes(item.id)} onChange={e=>note(item.id,e.target.value)} placeholder={saved.includes(item.id)?'Например, взять свой свет и уточнить парковку':'Сохраните площадку, чтобы добавить заметку'}/><small>До 500 символов. Заметка видна только в вашем браузере и не попадает в общую ссылку.</small></div>
      </article>)}</div>:<div className="saved-empty"><Icon name="heart" size={36}/><h2>{items.length?'Под эти условия вариантов нет':'Соберите места для своей съёмки'}</h2><p>{items.length?'Измените условия или покажите все сохранённые площадки.':'Нажмите на сердечко в каталоге или карточке площадки, и она появится здесь.'}</p>{items.length?<button type="button" className="button" onClick={()=>update('fits',false)}>Показать всю подборку</button>:<Link to="/#locations" className="button primary">Выбрать площадки<Icon name="arrow"/></Link>}</div>}
    </>}
    <p className="saved-final-note">Подборка не удерживает время и не подтверждает бронь. Итоговую цену и доступность проверяет сервер при отправке заявки.</p>
  </section>;
}
