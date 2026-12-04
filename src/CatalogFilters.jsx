import React, { useRef, useState } from 'react';
import { Icon } from './ui';
import { catalogAmenities, catalogDefaults, filterCatalog } from './catalog-state.mjs';
import './catalog.css';

export default function CatalogFilters({ criteria, onApply, locations, saved, availability, count }) {
  const dialog=useRef(null);
  const [draft,setDraft]=useState(criteria);
  const edit=(key,value)=>setDraft(old=>({...old,[key]:value}));
  const preview=filterCatalog(locations,draft,{saved,availability}).length;
  return <>
    <button className="button catalog-filter-launch" aria-haspopup="dialog" aria-controls="catalog-filters" onClick={()=> {setDraft({...criteria,amenities:[...criteria.amenities]});dialog.current.showModal();}}><Icon name="grid" size={17} />Фильтры{count>0 && <b>{count}</b>}</button>
    <dialog ref={dialog} className="catalog-filter-dialog" id="catalog-filters" aria-labelledby="catalog-filter-title" onClick={e=> {if(e.target===e.currentTarget) dialog.current.close();}}>
      <header><div><span className="eyebrow">ПОД ВАШУ СЪЁМКУ</span><h2 id="catalog-filter-title">Найдём то самое место.</h2></div><button aria-label="Закрыть фильтры" onClick={()=>dialog.current.close()}><Icon name="close" /></button></header>
      <form onSubmit={e=> {e.preventDefault();onApply(draft);dialog.current.close();}}>
        <div className="catalog-filter-body">
          <div className="catalog-filter-fields"><label>Размер команды<select value={draft.crew} onChange={e=>edit('crew',Number(e.target.value))}><option value={0}>Любая команда</option>{Array.from({length:25},(_,i)=><option key={i+1} value={i+1}>{i+1} чел.</option>)}</select></label><label>Бюджет за {draft.duration} ч., ₸<input type="number" min={0} max={9999999} step={1} value={draft.budget} onChange={e=>edit('budget',Number(e.target.value))} /></label></div>
          <p className="catalog-filter-hint">Бюджет 0 — без ограничения. Сравниваем полную аренду за {draft.duration} ч.</p>
          <fieldset><legend>Что должно быть на площадке?</legend><div className="catalog-filter-options">{catalogAmenities.map(name=><label key={name}><input type="checkbox" checked={draft.amenities.includes(name)} onChange={()=>edit('amenities',draft.amenities.includes(name)?draft.amenities.filter(n=>n!==name):[...draft.amenities,name])} /><span>{name}</span></label>)}</div></fieldset>
          <fieldset><legend>Какие карточки показать?</legend><label className="catalog-filter-check"><input type="checkbox" checked={draft.owners} onChange={e=>edit('owners',e.target.checked)} /><span>Только площадки владельцев<small>Опубликованные предложения, без образцов карточек.</small></span></label><label className="catalog-filter-check"><input type="checkbox" checked={draft.saved} onChange={e=>edit('saved',e.target.checked)} /><span>Моё избранное<small>Сохранённые площадки в этом браузере.</small></span></label></fieldset>
          <label className="catalog-filter-sort">Порядок карточек<select value={draft.sort} onChange={e=>edit('sort',e.target.value)}><option value="default">По умолчанию</option><option value="price">Сначала дешевле</option><option value="space">Сначала просторнее</option></select></label>
        </div>
        <footer><button type="button" className="catalog-filter-clear" onClick={()=>setDraft({...catalogDefaults,type:criteria.type,scene:criteria.scene,q:criteria.q,date:criteria.date,duration:criteria.duration,amenities:[]})}>Очистить фильтры</button><button className="button primary">{criteria.date && !availability ? 'Применить фильтры' : `Показать варианты · ${preview}`}</button></footer>
      </form>
    </dialog>
  </>;
}
