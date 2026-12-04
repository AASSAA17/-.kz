import test from 'node:test';
import assert from 'node:assert/strict';
import { savedIds,savedNotes,toggleFavorite,savedSettings,savedPath,savedFit,updateSavedNote } from '../src/saved-spaces.mjs';

test('favorites preserve legacy IDs, deduplicate and bound storage without mutating callers',()=>{
  const legacy=['loft','loft','719bf76a-71aa-4d2c-80b1-fbc389a75404',null,'../booking/private'];
  const ids=savedIds(legacy);assert.deepEqual(ids,['loft','719bf76a-71aa-4d2c-80b1-fbc389a75404']);assert.equal(legacy.length,5);
  assert.deepEqual(toggleFavorite(ids,'loft'),[ids[1]]);assert.equal(ids.length,2);assert.deepEqual(toggleFavorite(ids,'garden'),[...ids,'garden']);
  assert.equal(savedIds(Array.from({length:60},(_,i)=>'space-'+i)).length,50);
  assert.throws(()=>toggleFavorite(savedIds(Array.from({length:50},(_,i)=>'space-'+i)),'new'),/50/);
  assert.deepEqual(savedIds({id:'loft'}),[]);
});
test('private notes are bounded plain text and public links copy only approved shoot conditions',()=>{
  const notes=savedNotes({loft:'<b>Свой свет</b>\nПроверить вход\u0000',garden:'x'.repeat(700),bad:12,'../private':'secret'});
  assert.equal(notes.loft,'<b>Свой свет</b>\nПроверить вход');assert.equal(notes.garden.length,500);assert.equal(notes.bad,undefined);
  const settings=savedSettings('?date=2026-12-05&duration=3&crew=5&budget=40000&spaces=loft,garden,loft&note=private&token=private','2026-12-04','2027-03-04','2026-12-05');
  assert.equal(settings.shared,true);assert.deepEqual(settings.ids,['loft','garden']);
  const path=savedPath({...settings,notes,publicToken:'private'},settings.ids);assert.ok(!path.includes('private'));assert.ok(!path.includes('note'));assert.ok(path.includes('spaces=loft%2Cgarden'));
  assert.equal(savedSettings('?date=2026-02-30','2026-12-04','2027-03-04','2026-12-05').date,'');
  assert.equal(savedSettings('','2026-12-04','2027-03-04','2026-12-05').date,'2026-12-05');
  assert.equal(savedSettings('?duration=100&crew=0&budget=-1','2026-12-04','2027-03-04','2026-12-05').duration,2);
  assert.equal(new URLSearchParams(savedPath(settings).split('?')[1]).has('spaces'),false);
});
test('fit needs actual available slots, full-rental budget and enough crew capacity',()=>{
  const location={price:15000,capacity:4}, settings={duration:2,crew:4,budget:30000};
  assert.equal(savedFit(location,settings,undefined).fits,false);
  assert.deepEqual(savedFit(location,settings,['10:00']),{fits:true,reasons:[],total:30000});
  assert.equal(savedFit(location,{...settings,crew:5,budget:29000},[]).reasons.length,3);
  assert.equal(savedFit(location,{...settings,budget:0},['12:00']).fits,true);
});

test('new notes retain every active favorite before old notes from removed venues',()=>{
 const ids=Array.from({length:50},(_,i)=>'space-'+i);
 const notes=Object.fromEntries([...ids.slice(1).map(id=>[id,'Keep '+id]),['old-removed','Old note']]);
 const next=updateSavedNote(notes,ids,ids[0],'New note');
 assert.equal(Object.keys(next).length,50);assert.equal(next[ids[0]],'New note');assert.equal(next['old-removed'],undefined);
 assert.ok(ids.every(id=>typeof next[id]==='string'));assert.equal(notes[ids[0]],undefined);
 assert.equal(updateSavedNote(notes,ids,'not-saved','Unexpected'),notes);
});
