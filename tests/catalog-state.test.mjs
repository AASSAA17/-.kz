import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogSettings, catalogQuery, catalogReturnPath, filterCatalog } from '../src/catalog-state.mjs';
import { locations } from '../server/locations.mjs';
const settings=query=>catalogSettings(query,'2026-12-04','2027-03-04');
test('catalog links preserve allowed filters and reject invalid dates, redirects and private fields',()=> {
  const criteria=settings('?date=2026-12-05&duration=3&crew=6&budget=55000&amenity=Wi-Fi&amenity=Wi-Fi&owners=1&q=Studio&sort=price&token=private&returnTo=https://evil.test');
  assert.deepEqual(criteria.amenities,['Wi-Fi']);
  const canonical=catalogQuery(criteria);assert.equal(canonical.includes('private'),false);assert.equal(canonical.includes('returnTo'),false);
  assert.deepEqual(settings(canonical),criteria);
  const rejected=settings('?date=2026-02-30&duration=1e2&crew=-4&type=unknown&sort=x&amenity=unknown');
  assert.equal(rejected.date,'');assert.equal(rejected.duration,1);assert.equal(rejected.crew,0);assert.deepEqual(rejected.amenities,[]);
  assert.equal(catalogReturnPath('https://evil.test/?token=secret','2026-12-04','2027-03-04'),'/#locations');
});
test('catalog filtering respects whole-rental budget, capacity, amenities and fresh date availability',()=> {
  const criteria=settings('?date=2026-12-05&duration=2&crew=6&budget=30000&amenity=Wi-Fi');
  assert.deepEqual(filterCatalog(locations,criteria),[],'no unverified availability shown');
  const availability={date:'2026-12-05',duration:2,locations:locations.map(l=>({id:l.id,times:l.id==='garden'?[]:['10:00']}))};
  const result=filterCatalog(locations,criteria,{availability});
  assert.deepEqual(result.map(l=>l.name),['Loft 01','Daylight Studio']);
  assert.deepEqual(filterCatalog(locations,criteria,{availability:{...availability,duration:1}}),[]);
  assert.deepEqual(filterCatalog(locations,settings('?owners=1')),[],'seed data cannot appear as an owner offer');
  assert.deepEqual(filterCatalog(locations,settings('?saved=1'),{saved:['loft']}).map(l=>l.id),['loft']);
});
