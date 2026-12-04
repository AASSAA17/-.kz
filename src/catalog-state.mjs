export const catalogAmenities = ['Естественный свет', 'Wi-Fi', 'Гримёрная', 'Парковка'];
export const catalogTypes = ['Все локации','Лофт','Циклорама','На открытом воздухе','Сад','Ангар','Крыша','Студия','Зал','Интерьерная площадка','Другое'];
export const catalogDefaults = { type: 'Все локации', scene: '', q: '', sort: 'default', date: '', duration: 1, crew: 0, budget: 0, saved: false, owners: false, amenities: [] };

export function catalogSettings(search, today, lastDate) {
  const params = new URLSearchParams(search);
  const integer = (key,min,max,fallback) => {
    const raw = params.get(key) || '', value = Number(raw);
    return /^\d+$/.test(raw) && Number.isSafeInteger(value) && value >= min && value <= max ? value : fallback;
  };
  const date=params.get('date') || '', parsed=new Date(date+'T00:00:00Z');
  return {
    type: catalogTypes.includes(params.get('type')) ? params.get('type') : catalogDefaults.type,
    scene: ['portrait','brand','lifestyle','video'].includes(params.get('scene')) ? params.get('scene') : '',
    q: (params.get('q') || '').replace(/[\u0000-\u001f\u007f]/g,'').slice(0,80),
    sort: ['price','space'].includes(params.get('sort')) ? params.get('sort') : 'default',
    date: /^\d{4}-\d{2}-\d{2}$/.test(date) && date>=today && date<=lastDate && Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10)===date ? date : '',
    duration: integer('duration',1,8,1), crew: integer('crew',0,25,0), budget: integer('budget',0,9999999,0),
    saved: params.get('saved')==='1', owners: params.get('owners')==='1',
    amenities: catalogAmenities.filter(name=>params.getAll('amenity').includes(name)),
  };
}
export function catalogQuery(value) {
  const query=new URLSearchParams();
  for (const key of ['type','scene','q','sort','date','duration','crew','budget']) if(value[key]!==catalogDefaults[key]) query.set(key,String(value[key]));
  if(value.saved) query.set('saved','1'); if(value.owners) query.set('owners','1');
  for(const name of catalogAmenities) if(value.amenities.includes(name)) query.append('amenity',name);
  return query.toString();
}
export function catalogReturnPath(raw, today, lastDate) {
  // Never accept a URL or arbitrary return path. Rebuild known public filters only.
  const query=catalogQuery(catalogSettings(typeof raw==='string' ? raw.slice(0,2500) : '',today,lastDate));
  return '/'+(query ? '?'+query : '')+'#locations';
}
export function filterCatalog(locations, criteria, { saved = [], availability = null } = {}) {
  const times=new Map(availability?.locations.map(l=>[l.id,l.times]) || []);
  if(criteria.date && (!availability || availability.date!==criteria.date || availability.duration!==criteria.duration)) return [];
  const matchesFormat = l => ({portrait: l.amenities?.includes('Естественный свет'),brand: l.type==='Циклорама',lifestyle: ['Сад','Лофт','Интерьерная площадка'].includes(l.type),video: ['Ангар','Зал'].includes(l.type)})[criteria.scene];
  const list=locations.filter(l=> (criteria.type==='Все локации' || l.type===criteria.type || criteria.type==='На открытом воздухе' && ['Крыша','Сад'].includes(l.type)) &&
    (!criteria.owners || l.demo===false) && criteria.amenities.every(name=>l.amenities?.includes(name)) &&
    (!criteria.date || times.get(l.id)?.length) && (!criteria.crew || l.capacity>=criteria.crew) &&
    (!criteria.budget || l.price*criteria.duration<=criteria.budget) && (!criteria.saved || saved.includes(l.id)) &&
    (!criteria.scene || matchesFormat(l)) && `${l.name} ${l.description} ${l.type}`.toLocaleLowerCase('ru').includes(criteria.q.trim().toLocaleLowerCase('ru')));
  if(criteria.sort==='price') list.sort((a,b)=>a.price-b.price || a.id.localeCompare(b.id));
  if(criteria.sort==='space') list.sort((a,b)=>b.area-a.area || a.id.localeCompare(b.id));
  return list;
}
