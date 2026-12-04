import { test } from 'node:test';
import { fixture } from './helpers.mjs';
import { exerciseMarketplace } from './marketplace-checks.mjs';
test('marketplace first sprint: owner to customer with truthful brief search', async t => { const f=await fixture(t); await exerciseMarketplace(t,f); });
