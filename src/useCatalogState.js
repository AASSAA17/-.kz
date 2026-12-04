import { useEffect, useState } from 'react';
import { astanaDate } from './lib';
import { catalogSettings, catalogQuery } from './catalog-state.mjs';

export default function useCatalogState() {
  const read=()=>catalogSettings(window.location.search,astanaDate(),astanaDate(90));
  const [criteria,setCriteria]=useState(read);
  const query=catalogQuery(criteria);
  useEffect(()=> {
    if(window.location.pathname!=='/') return;
    const next='/'+(query ? '?'+query : '')+window.location.hash;
    if(next!==window.location.pathname+window.location.search+window.location.hash) window.history.replaceState(window.history.state,'',next);
  },[query]);
  useEffect(()=> {
    const restore=()=> { if(window.location.pathname==='/') setCriteria(read()); };
    window.addEventListener('popstate',restore);return()=>window.removeEventListener('popstate',restore);
  },[]);
  return [criteria,setCriteria,query];
}
