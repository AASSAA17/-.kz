import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fixture, AT } from './helpers.mjs';
import { oauthConfiguration, verifyGoogleIdentity } from '../server/oauth.mjs';
import { generateKeyPair, SignJWT } from 'jose';
const configs=()=>{const result=oauthConfiguration({});result.google.clientId='local-test-client';result.google.clientSecret='not-a-real-secret';return result;};
const profile={subject:'google-test-user',email:'social@example.test',firstName:'Новый',lastName:'Клиент'};
const cookieFrom=(response,name)=>response.headers.getSetCookie().find(v=>v.startsWith(name+'='))?.split(';')[0];
async function start(f,body={},cookie) {
  const response=await fetch(f.base+'/api/auth/oauth/google/start',{method:'POST',headers:{Origin:f.base,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)});
  const json=await response.json();assert.equal(response.status,200);
  return {url:new URL(json.authorizationUrl),cookie:cookieFrom(response,'semka_oauth_google')};
}
const callback=(f,flow,extra='code=local-code')=>fetch(f.base+'/api/auth/oauth/google/callback?state='+flow.url.searchParams.get('state')+'&'+extra,{headers:{Cookie:flow.cookie},redirect:'manual'});
test('Google ID token verification rejects wrong issuer, audience, nonce, unverified email and forged signatures',async()=> {
  const {publicKey,privateKey}=await generateKeyPair('RS256');
  const other=await generateKeyPair('RS256');
  const sign=(claims={},key=privateKey)=>new SignJWT({nonce:'once',email:'social@example.test',email_verified:true,sub:'stable-id',...claims}).setProtectedHeader({alg:'RS256'}).setIssuer(claims.iss||'https://accounts.google.com').setAudience(claims.aud||'client').setIssuedAt().setExpirationTime('5m').sign(key);
  const config={clientId:'client',nonce:'once'};
  assert.equal((await verifyGoogleIdentity(await sign(),config,publicKey)).subject,'stable-id');
  for(const claims of [{iss:'https://evil.test'},{aud:'another-app'},{nonce:'replay'},{email_verified:false},{azp:'another-app'},{aud:['client','another-app']}]) await assert.rejects(verifyGoogleIdentity(await sign(claims),config,publicKey));
  const missingExpiry=await new SignJWT({nonce:'once',email:'social@example.test',email_verified:true,sub:'stable-id'}).setProtectedHeader({alg:'RS256'}).setIssuer('https://accounts.google.com').setAudience('client').setIssuedAt().sign(privateKey);
  await assert.rejects(verifyGoogleIdentity(missingExpiry,config,publicKey));
  await assert.rejects(verifyGoogleIdentity(await sign({},other.privateKey),config,publicKey));
});
test('OAuth disabled providers fail closed and do not reveal client secrets',async t=> {
  const f=await fixture(t,{oauthConfigs:oauthConfiguration({})});
  const config=(await f.api('/api/auth/config')).data;
  assert.deepEqual(config.providers.map(p=>p.enabled),[false,false,false]);
  assert.equal((await f.api('/api/auth/oauth/google/start',{method:'POST',body:{}})).status,503);
  assert.equal(JSON.stringify(config).includes('clientSecret'),false);
});
test('OAuth state is browser-bound, PKCE-protected, one-time and expiring; denial creates no session',async t=> {
  let calls=0;const f=await fixture(t,{oauthConfigs:configs(),oauthExchange:async()=>{calls++;return profile;}});
  const flow=await start(f,{returnTo:'https://evil.test'});
  assert.equal(flow.url.hostname,'accounts.google.com');assert.equal(flow.url.searchParams.get('scope'),'openid email profile');
  assert.equal(flow.url.searchParams.get('code_challenge_method'),'S256');assert.ok(flow.url.searchParams.get('nonce'));
  const state=flow.url.searchParams.get('state'),row=await f.app.db.prepare('SELECT * FROM oauth_flows WHERE state_hash=?').get(createHash('sha256').update(state).digest('hex'));
  assert.equal(row.return_path,'/profile');assert.equal(createHash('sha256').update(row.code_verifier).digest('base64url'),flow.url.searchParams.get('code_challenge'));
  const foreign=await fetch(f.base+'/api/auth/oauth/google/callback?state='+state+'&code=local',{redirect:'manual'});assert.equal(foreign.status,400);assert.equal(calls,0);
  const denied=await callback(f,flow,'error=access_denied');assert.equal(denied.headers.get('location'),'/login?oauth_error=denied');assert.equal(cookieFrom(denied,'semka_user_session'),undefined);
  assert.equal((await callback(f,flow)).status,400);assert.equal(calls,0);
  const expired=await start(f);f.setTime(AT+11*60000);assert.equal((await callback(f,expired)).status,400);assert.equal(calls,0);
});
test('new social account completes consented profile, keeps phone unverified and signs in by provider subject after restart',async t=> {
  let identity={...profile};const f=await fixture(t,{oauthConfigs:configs(),oauthExchange:async()=>identity});
  const flow=await start(f,{returnTo:'/owner'}),returned=await callback(f,flow);
  assert.equal(returned.headers.get('location'),'/complete-account');
  const signup=cookieFrom(returned,'semka_oauth_signup');assert.ok(signup);
  assert.equal(cookieFrom(returned,'semka_user_session'),undefined);
  const info=await f.api('/api/auth/oauth/enrollment',{cookie:signup});assert.equal(info.data.email,profile.email);
  assert.equal((await f.api('/api/auth/oauth/enrollment',{method:'POST',cookie:signup,body:{phone:'+77001234111',firstName:'Новый',consent:false}})).status,400);
  const completed=await f.api('/api/auth/oauth/enrollment',{method:'POST',cookie:signup,body:{phone:'+77001234111',firstName:'Новый',lastName:'Клиент',consent:true,role:'admin'}});
  assert.equal(completed.status,201);assert.equal(completed.data.returnTo,'/owner');
  const session=completed.headers.get('set-cookie').match(/semka_user_session=[a-f0-9]+/)[0];
  const user=(await f.api('/api/auth/session',{cookie:session})).data.user;assert.equal(user.role,'client');
  assert.equal((await f.app.db.prepare('SELECT phone_verified_at FROM users WHERE id=?').get(user.id)).phone_verified_at,null);
  assert.equal((await f.api('/api/auth/oauth/enrollment',{method:'POST',cookie:signup,body:{phone:'+77001234111',firstName:'Новый',consent:true}})).status,401);
  await f.restart();identity={...profile,email:'changed@example.test'};
  const next=await callback(f,await start(f));assert.equal(next.headers.get('location'),'/profile');
  const logged=cookieFrom(next,'semka_user_session');assert.equal((await f.api('/api/auth/session',{cookie:logged})).data.user.id,user.id);
  assert.equal((await f.api('/api/auth/oauth/connections',{cookie:logged})).data.providers.find(p=>p.id==='google').connected,true);
});
test('email equality cannot take over an existing account; linking requires its active original session',async t=> {
  const f=await fixture(t,{oauthConfigs:configs(),oauthExchange:async()=>profile});
  const password='Local-test-password-2026!';
  const registered=await f.api('/api/auth/register',{method:'POST',body:{firstName:'Старый',lastName:'Клиент',email:profile.email,phone:'+77001234222',password,passwordRepeat:password,consent:true}});
  await f.api('/api/auth/verify-phone',{method:'POST',body:{email:profile.email,code:registered.data.devCode}});
  const original=(await f.api('/api/auth/login',{method:'POST',body:{email:profile.email,password}})).headers.get('set-cookie').split(';')[0];
  const collision=await callback(f,await start(f));assert.equal(collision.headers.get('location'),'/login?oauth_error=exists');assert.equal(cookieFrom(collision,'semka_user_session'),undefined);
  const linked=await callback(f,await start(f,{link:true},original));assert.equal(linked.headers.get('location'),'/profile?oauth=linked');
  assert.equal((await f.api('/api/auth/oauth/connections',{cookie:original})).data.providers.find(p=>p.id==='google').connected,true);
  const pending=await start(f,{link:true},original);await f.api('/api/auth/logout',{method:'POST',cookie:original});
  assert.equal((await callback(f,pending)).headers.get('location'),'/login?oauth_error=link');
});
