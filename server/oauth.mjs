import { randomBytes, randomUUID, createHash, timingSafeEqual } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';

const hash=value=>createHash('sha256').update(value).digest('hex');
const token=()=>randomBytes(32).toString('hex');
const TTL=10*60000;
const safeReturn=value=>['/profile','/owner','/brief'].includes(value) ? value : '/profile';
const definitions={
  google:{name:'Google',authorize:'https://accounts.google.com/o/oauth2/v2/auth',token:'https://oauth2.googleapis.com/token',scope:'openid email profile'},
  github:{name:'GitHub',authorize:'https://github.com/login/oauth/authorize',token:'https://github.com/login/oauth/access_token',scope:'read:user user:email'},
  yandex:{name:'Яндекс',authorize:'https://oauth.yandex.ru/authorize',token:'https://oauth.yandex.ru/token',scope:'login:email login:info'},
};
const googleKeys=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'),{timeoutDuration:8000});
export async function verifyGoogleIdentity(idToken,{clientId,nonce},key=googleKeys) {
  const {payload}=await jwtVerify(idToken,key,{issuer:['https://accounts.google.com','accounts.google.com'],audience:clientId,algorithms:['RS256'],maxTokenAge:'10m',requiredClaims:['sub','exp','iat']});
  if(payload.nonce!==nonce || payload.email_verified!==true || (payload.azp!==undefined&&payload.azp!==clientId) || (Array.isArray(payload.aud)&&payload.aud.length>1&&payload.azp!==clientId)) throw Error('OAUTH_IDENTITY_INVALID');
  return {subject:payload.sub,email:payload.email,firstName:payload.given_name||payload.name||'Пользователь',lastName:payload.family_name||''};
}
export function oauthConfiguration(env=process.env) {
  return Object.fromEntries(Object.entries(definitions).map(([id,definition])=>[id,{...definition,clientId:env[`OAUTH_${id.toUpperCase()}_CLIENT_ID`]||'',clientSecret:env[`OAUTH_${id.toUpperCase()}_CLIENT_SECRET`]||''}]));
}
async function jsonFetch(url,options) {
  const response=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!response.ok) throw Error('OAUTH_PROVIDER_ERROR');
  const text=await response.text();if(text.length>100000) throw Error('OAUTH_PROVIDER_ERROR');
  return JSON.parse(text);
}
export async function exchangeOAuth({provider,config,code,verifier,nonce,redirectUri}) {
  const tokens=await jsonFetch(config.token,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:new URLSearchParams({grant_type:'authorization_code',client_id:config.clientId,client_secret:config.clientSecret,code,redirect_uri:redirectUri,code_verifier:verifier})});
  if(typeof tokens.access_token!=='string'||tokens.access_token.length>10000) throw Error('OAUTH_PROVIDER_ERROR');
  if(provider==='google') {
    return verifyGoogleIdentity(tokens.id_token,{clientId:config.clientId,nonce});
  }
  if(provider==='github') {
    const headers={Authorization:'Bearer '+tokens.access_token,Accept:'application/vnd.github+json','User-Agent':'Semka-Sign-In','X-GitHub-Api-Version':'2022-11-28'};
    const user=await jsonFetch('https://api.github.com/user',{headers});
    const emails=await jsonFetch('https://api.github.com/user/emails',{headers});
    const email=Array.isArray(emails)&&emails.find(e=>e.primary===true&&e.verified===true)?.email;
    return {subject:String(user.id||''),email,firstName:user.name||user.login||'Пользователь',lastName:''};
  }
  const user=await jsonFetch('https://login.yandex.ru/info?format=json',{headers:{Authorization:'OAuth '+tokens.access_token}});
  return {subject:user.id,email:user.default_email,firstName:user.first_name||user.display_name||'Пользователь',lastName:user.last_name||''};
}
export function createOAuth({db,now,production,allowedOrigin,fail,send,jsonBody,textField,normalizePhone,userSession,setUserCookie,configs=oauthConfiguration(),exchange=exchangeOAuth,registered}) {
  const enabled=id=>Boolean(configs[id]?.clientId&&configs[id]?.clientSecret);
  const providers=()=>Object.entries(definitions).map(([id,p])=>({id,name:p.name,enabled:enabled(id)}));
  const appendCookie=(res,value)=>res.setHeader('Set-Cookie',[].concat(res.getHeader('Set-Cookie')||[],value));
  function cookie(res,name,value,seconds=TTL/1000,lax=false) { appendCookie(res,`${name}=${value}; Path=/api/auth/oauth; HttpOnly; SameSite=${lax?'Lax':'Strict'}; Max-Age=${seconds}${production||allowedOrigin?.startsWith('https:')?'; Secure':''}`); }
  function readCookie(req,name) {return (req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(name+'='))?.slice(name.length+1)||'';}
  function origin(req) {
    if(allowedOrigin) return allowedOrigin;
    const url=new URL('http://'+req.headers.host);
    if(!['127.0.0.1','localhost','[::1]'].includes(url.hostname)) fail(503,'Для входа настройте адрес сайта.','OAUTH_ORIGIN_REQUIRED');
    return url.origin;
  }
  function redirect(res,path) {res.statusCode=303;res.setHeader('Location',path);res.setHeader('Cache-Control','no-store');res.end();}
  async function issueSession(tx,userId) {const value=token();await tx.prepare('INSERT INTO user_sessions(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)').run(hash(value),userId,now()+8*3600000,new Date(now()).toISOString());return value;}
  async function audit(tx,id,action) {await tx.prepare('INSERT INTO audit_events(user_id,action,detail,created_at) VALUES(?,?,?,?)').run(id,action,'Вход через внешний сервис; телефон не подтверждается',new Date(now()).toISOString());}
  async function handle(req,res,path,method,url) {
    const route=path.match(/^\/api\/auth\/oauth\/(google|github|yandex)\/(start|callback)$/);
    if(route) {
      const [,provider,action]=route, config=configs[provider], cookieName='semka_oauth_'+provider;
      if(!enabled(provider)) fail(503,'Этот способ входа пока недоступен. Выберите другой.','OAUTH_UNAVAILABLE');
      const redirectUri=origin(req)+'/api/auth/oauth/'+provider+'/callback';
      if(action==='start'&&method==='POST') {
        const body=await jsonBody(req), user=body.link===true?await userSession(req):null;
        if(body.link===true&&!user) fail(401,'Сначала войдите в аккаунт.','UNAUTHORIZED');
        const state=token(), browser=token(), verifier=randomBytes(32).toString('base64url'), nonce=token(), at=now(), ip=hash(req.socket.remoteAddress||'unknown');
        await db.transaction(async tx=> {
          await tx.prepare('DELETE FROM oauth_flows WHERE expires_at<=?').run(at);
          await tx.prepare('DELETE FROM oauth_enrollments WHERE expires_at<=?').run(at);
          const count=await tx.prepare('SELECT COUNT(*) AS count FROM oauth_flows WHERE ip_hash=?').get(ip);
          if(Number(count.count)>=10) fail(429,'Слишком много попыток входа. Попробуйте позже.','RATE_LIMIT');
          await tx.prepare('INSERT INTO oauth_flows(state_hash,browser_hash,provider,code_verifier,nonce,return_path,link_user_id,link_session_hash,ip_hash,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(hash(state),hash(browser),provider,verifier,nonce,user?'/profile':safeReturn(body.returnTo),user?.id||null,user?.token_hash||null,ip,at+TTL);
        },['oauth:start:'+ip]);
        cookie(res,cookieName,browser,TTL/1000,true);
        const target=new URL(config.authorize);
        for(const [key,value] of Object.entries({response_type:'code',client_id:config.clientId,redirect_uri:redirectUri,scope:config.scope,state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',...(provider==='google'?{nonce,prompt:'select_account'}:{})})) target.searchParams.set(key,value);
        send(res,200,{authorizationUrl:target.href});return true;
      }
      if(action==='callback'&&method==='GET') {
        const state=url.searchParams.get('state')||'',browser=readCookie(req,cookieName);
        if(!/^[a-f0-9]{64}$/.test(state)||!/^[a-f0-9]{64}$/.test(browser)) fail(400,'Сессия входа недействительна. Начните вход заново.','OAUTH_STATE');
        const flow=await db.transaction(async tx=> {
          const row=await tx.prepare('SELECT * FROM oauth_flows WHERE state_hash=?').get(hash(state));
          if(!row||row.provider!==provider||row.expires_at<=now()||!timingSafeEqual(Buffer.from(row.browser_hash),Buffer.from(hash(browser)))) fail(400,'Сессия входа истекла или принадлежит другому браузеру.','OAUTH_STATE');
          await tx.prepare('DELETE FROM oauth_flows WHERE state_hash=?').run(hash(state));return row;
        },['oauth:state:'+hash(state)]);
        const clear=()=>cookie(res,cookieName,'',0,true);
        if(url.searchParams.has('error')) {clear();redirect(res,'/login?oauth_error=denied');return true;}
        const code=url.searchParams.get('code')||'';
        if(!code||code.length>4096) {clear();redirect(res,'/login?oauth_error=failed');return true;}
        let identity;
        try {identity=await exchange({provider,config,code,verifier:flow.code_verifier,nonce:flow.nonce,redirectUri});}
        catch {clear();redirect(res,'/login?oauth_error=failed');return true;}
        if(typeof identity.subject!=='string'||!identity.subject||identity.subject.length>255||typeof identity.email!=='string'||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identity.email)||identity.email.length>254) {clear();redirect(res,'/login?oauth_error=email');return true;}
        identity.email=identity.email.toLowerCase();
        const result=await db.transaction(async tx=> {
          const linked=await tx.prepare('SELECT user_id FROM oauth_identities WHERE provider=? AND subject=?').get(provider,identity.subject);
          if(flow.link_user_id) {
            const original=await tx.prepare('SELECT user_id FROM user_sessions WHERE token_hash=? AND expires_at>?').get(flow.link_session_hash,now());
            if(!original||original.user_id!==flow.link_user_id||linked&&linked.user_id!==flow.link_user_id) return {error:'link'};
            const existing=await tx.prepare('SELECT subject FROM oauth_identities WHERE provider=? AND user_id=?').get(provider,flow.link_user_id);
            if(existing&&existing.subject!==identity.subject) return {error:'link'};
            if(!linked) await tx.prepare('INSERT INTO oauth_identities(provider,subject,user_id,email_at_link,created_at) VALUES(?,?,?,?,?)').run(provider,identity.subject,flow.link_user_id,identity.email,new Date(now()).toISOString());
            await audit(tx,flow.link_user_id,'oauth_linked:'+provider);return {linked:true};
          }
          if(linked) {await audit(tx,linked.user_id,'oauth_login:'+provider);return {session:await issueSession(tx,linked.user_id)};}
          // Email equality never grants access to an existing account.
          if(await tx.prepare('SELECT id FROM users WHERE email=?').get(identity.email)) return {error:'exists'};
          const enrollment=token();
          await tx.prepare('INSERT INTO oauth_enrollments(token_hash,provider,subject,email,first_name,last_name,return_path,expires_at) VALUES(?,?,?,?,?,?,?,?)').run(hash(enrollment),provider,identity.subject,identity.email,String(identity.firstName||'Пользователь').slice(0,60),String(identity.lastName||'').slice(0,60),flow.return_path,now()+TTL);
          return {enrollment};
        },['oauth:identity:'+provider+':'+hash(identity.subject),'oauth:email:'+hash(identity.email),...(flow.link_user_id?['oauth:user:'+flow.link_user_id]:[])]);
        if(result.session) setUserCookie(res,result.session,req);
        clear();
        if(result.enrollment) cookie(res,'semka_oauth_signup',result.enrollment);
        redirect(res,result.error?'/login?oauth_error='+result.error:result.linked?'/profile?oauth=linked':result.enrollment?'/complete-account':flow.return_path);return true;
      }
      fail(405,'Метод не поддерживается.','METHOD_NOT_ALLOWED');
    }
    if(path==='/api/auth/oauth/enrollment'&&['GET','POST'].includes(method)) {
      const value=readCookie(req,'semka_oauth_signup');
      if(!/^[a-f0-9]{64}$/.test(value)) fail(401,'Начните вход через сервис заново.','OAUTH_ENROLLMENT');
      const enrollment=await db.prepare('SELECT * FROM oauth_enrollments WHERE token_hash=? AND expires_at>?').get(hash(value),now());
      if(!enrollment) fail(401,'Время завершения регистрации истекло.','OAUTH_ENROLLMENT');
      if(method==='GET') {send(res,200,{firstName:enrollment.first_name,lastName:enrollment.last_name,email:enrollment.email,provider:enrollment.provider});return true;}
      const body=await jsonBody(req), phone=normalizePhone(body.phone);
      if(body.consent!==true) fail(400,'Подтвердите создание аккаунта.','CONSENT_REQUIRED');
      const first=textField(body.firstName,'Имя',{min:2,max:60}),last=textField(body.lastName||'','Фамилия',{max:60});
      const session=await db.transaction(async tx=> {
        const row=await tx.prepare('SELECT * FROM oauth_enrollments WHERE token_hash=? AND expires_at>?').get(hash(value),now());
        if(!row) fail(409,'Регистрация уже завершена или истекла.','OAUTH_ENROLLMENT');
        if(await tx.prepare('SELECT id FROM users WHERE email=? OR phone=?').get(row.email,phone)) fail(409,'Такой аккаунт уже существует. Войдите прежним способом и подключите сервис в профиле.','ACCOUNT_EXISTS');
        if(await tx.prepare('SELECT user_id FROM oauth_identities WHERE provider=? AND subject=?').get(row.provider,row.subject)) fail(409,'Аккаунт уже подключён. Начните вход заново.','ACCOUNT_EXISTS');
        const id=randomUUID(),stamp=new Date(now()).toISOString();
        await tx.prepare('INSERT INTO users(id,first_name,last_name,email,phone,password_hash,password_salt,role,created_at,updated_at) VALUES(?,?,?,?,?,?,?,\'client\',?,?)').run(id,first,last,row.email,phone,randomBytes(64).toString('hex'),randomBytes(16).toString('hex'),stamp,stamp);
        await tx.prepare('INSERT INTO oauth_identities(provider,subject,user_id,email_at_link,created_at) VALUES(?,?,?,?,?)').run(row.provider,row.subject,id,row.email,stamp);
        await tx.prepare('DELETE FROM oauth_enrollments WHERE token_hash=?').run(hash(value));await audit(tx,id,'oauth_registered:'+row.provider);
        await registered?.(tx,id,row.email);
        return issueSession(tx,id);
      },['oauth:signup:'+hash(value),'oauth:identity:'+enrollment.provider+':'+hash(enrollment.subject),'oauth:email:'+hash(enrollment.email),'auth:register:'+hash(phone)]);
      setUserCookie(res,session,req);cookie(res,'semka_oauth_signup','',0);send(res,201,{ok:true,returnTo:safeReturn(enrollment.return_path)});return true;
    }
    if(path==='/api/auth/oauth/connections'&&method==='GET') {
      const user=await userSession(req);if(!user) fail(401,'Войдите в аккаунт.','UNAUTHORIZED');
      const rows=await db.prepare('SELECT provider FROM oauth_identities WHERE user_id=?').all(user.id);
      send(res,200,{providers:providers().map(p=>({...p,connected:rows.some(r=>r.provider===p.id)}))});return true;
    }
    return false;
  }
  return {handle,providers};
}
