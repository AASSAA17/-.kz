import test from 'node:test';
import assert from 'node:assert/strict';
import { briefSettings,briefQuery,briefComparison,briefExplanation } from '../src/brief-links.mjs';
test('shared brief preserves public conditions and excludes arbitrary and private URL fields',()=> {
  const settings = briefSettings('?date=2026-12-05&duration=3&crew=6&budget=55000&quiet=true&demo=true&time=14:00&token=private&phone=777','2026-12-04','2027-03-04','2026-12-05');
  const query = briefQuery(settings);
  assert.equal(query.get('budget'),'55000');assert.equal(query.has('token'),false);assert.equal(query.has('phone'),false);
  assert.deepEqual(briefSettings(query,'2026-12-04','2027-03-04','2026-12-05'),settings);
  const comparison=new URL(briefComparison(settings,['loft','garden']),'https://example.test');
  assert.equal(comparison.searchParams.get('crew'),'6');assert.equal(comparison.searchParams.get('locations'),'loft,garden');
  assert.equal(comparison.searchParams.get('quiet'),'true');
  const invalid=briefSettings('?date=2026-02-30&duration=10&time=24:00&crew=-1','2026-12-04','2027-03-04','2026-12-05');
  assert.equal(invalid.date,'2026-12-05');assert.equal(invalid.time,'');assert.equal(invalid.duration,2);
});
test('changing a proposed slot updates the exact match, reasons and concrete compromises',()=> {
  const loc={price:14000,total:28000,capacity:6,quiet:'confirmed'};
  const criteria={date:'2026-12-05',duration:2,crew:4,budget:30000,quiet:true,time:'14:00'};
  assert.equal(briefExplanation(loc,criteria,'14:00').exact,true);
  const changed=briefExplanation(loc,criteria,'15:00');
  assert.equal(changed.exact,false);assert.match(changed.compromises[0],/14:00.*15:00/);assert.match(changed.reasons[0],/15:00/);
  const unknown=briefExplanation({...loc,quiet:'unknown',total:32000},criteria,'14:00');assert.equal(unknown.compromises.length,2);
});
