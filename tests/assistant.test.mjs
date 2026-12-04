import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './helpers.mjs';
import { createHelpResponder, helpCards } from '../server/assistant.mjs';

test('assistant returns only curated public facts even when a model attempts to invent content', async () => {
  const answer = await createHelpResponder(async () => ['payment','https://evil.test'])('Сколько стоит аренда?');
  assert.equal(answer.mode,'guide');
  assert.ok(answer.cards.every(c => helpCards.some(source => c.text===source.text && c.href===source.href)));
  const offline = await createHelpResponder(async()=> { throw Error('offline'); })('Как разместить площадку?');
  assert.equal(offline.mode,'guide'); assert.ok(offline.cards.some(c=>c.id==='owner'));
  const generated = await createHelpResponder(async()=>['quiet','brief','quiet'])('Тихая комната');
  assert.equal(generated.mode,'ai'); assert.deepEqual(generated.cards.map(c=>c.id),['quiet','brief']);
});
test('assistant has no private session context, blocks contact data, limits requests and enforces origin', async t => {
  const seen=[];
  const f = await fixture(t,{assistantGenerate:async question=> {seen.push(question); return ['brief'];}});
  const ask = question=>f.api('/api/assistant',{method:'POST',body:{question}});
  const answer = await ask('Где найти локацию?'); assert.equal(answer.status,200); assert.equal(answer.data.mode,'ai');
  assert.deepEqual(seen,['Где найти локацию?']);
  assert.equal((await ask('Мой телефон +7 777 123 45 67')).data.code,'PRIVATE_DATA');
  assert.equal((await ask('Напишите мне user@example.test')).data.code,'PRIVATE_DATA');
  assert.equal((await ask('Ссылка /booking/'+'a'.repeat(48))).data.code,'PRIVATE_DATA');
  assert.equal(seen.length,1);
  assert.equal((await ask('x'.repeat(1001))).status,400);
  assert.equal((await f.api('/api/assistant',{method:'POST',body:{question:'Подобрать локацию'},headers:{Origin:'https://other.test'}})).status,403);
  for(let i=0;i<15;i++) assert.equal((await ask('Как выбрать локацию?')).status,200);
  assert.equal((await ask('Как выбрать локацию?')).status,429);
});
