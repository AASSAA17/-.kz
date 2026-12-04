import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { notificationConfig,createNotificationTransports,SendFailure } from '../server/notification-transports.mjs';
import { notificationMessage } from '../server/notifications.mjs';
import { validateContact } from '../src/booking-flow.mjs';

test('SMTP configuration requires TLS outside an explicit loopback-only development receiver',()=>{
  assert.deepEqual(notificationConfig({}).email,false);
  assert.throws(()=>notificationConfig({EMAIL_ENABLED:'true'}),/SMTP/);
  assert.throws(()=>notificationConfig({SMS_ENABLED:'true'}),/SMSC/);
  const gmail=notificationConfig({EMAIL_ENABLED:'true',SMTP_HOST:'smtp.gmail.com',SMTP_PORT:'465',SMTP_USER:'sender@example.test',SMTP_PASSWORD:'secret',SMTP_FROM:'sender@example.test'});
  assert.equal(gmail.smtp.secure,true);assert.equal(gmail.smtp.requireTLS,true);assert.equal(gmail.smtp.ignoreTLS,false);
  assert.throws(()=>notificationConfig({EMAIL_ENABLED:'true',SMTP_HOST:'example.test',SMTP_LOCAL_PLAINTEXT:'true',SMTP_FROM:'sender@example.test'}),/SMTP/);
  assert.throws(()=>notificationConfig({EMAIL_ENABLED:'true',SMTP_HOST:'localhost',SMTP_LOCAL_PLAINTEXT:'true',SMTP_FROM:'sender@example.test'},{production:true}),/SMTP/);
  assert.throws(()=>notificationConfig({NOTIFICATIONS_SITE_URL:'https://example.test/path'}),/origin/);
  assert.throws(()=>notificationConfig({NOTIFICATIONS_SITE_URL:'http://example.test'},{production:true}),/HTTPS/);
  assert.equal(validateContact({name:'Арсен',phone:'+77001234567',email:'bad'}).valid,false);
});
test('messages escape user text and adapters separate rejected, retryable and ambiguous delivery',async()=>{
  const row={id:'1234',entity_id:'booking1234',channel:'email',kind:'confirmed',recipient:'receiver@example.test',payload_json:JSON.stringify({locationName:'<script>bad()</script>',date:'2026-12-05',startTime:'10:00',endTime:'12:00',totalPrice:30000,publicToken:'NEVER_INCLUDE'})};
  const message=notificationMessage(row,'https://example.test');assert.ok(message.html.includes('&lt;script&gt;'));assert.ok(!message.html.includes('<script>'));assert.ok(!message.text.includes('NEVER_INCLUDE'));
  for(const [error,retry,uncertain] of [[{responseCode:450},true,false],[{responseCode:550},false,false],[{code:'ECONNREFUSED'},true,false],[{code:'EAUTH'},false,false],[{code:'ETIMEDOUT'},false,true]]) {
    const transport=createNotificationTransports({email:true},{mailer:()=>({sendMail:async()=>{throw error;},close(){}})});
    await assert.rejects(transport.send(row,message),e=>e instanceof SendFailure&&e.retry===retry&&e.uncertain===uncertain);
  }
  let request;
  const sms=createNotificationTransports({sms:true,smsKey:'private',smsSender:'Sender'},{fetchImpl:async(url,options)=>{request={url,options};return{ok:true,json:async()=>({id:'provider-id',cnt:2})};}});
  assert.equal(await sms.send({...row,channel:'sms',recipient:'+77001234567'},message),'provider-id');
  assert.equal(request.url,'https://smsc.kz/sys/send.php');assert.equal(request.options.method,'POST');assert.equal(request.options.body.get('apikey'),'private');assert.equal(request.options.body.get('id'),row.id);
  const failed=createNotificationTransports({sms:true},{fetchImpl:async()=>{throw Error('contains secrets');}});
  await assert.rejects(failed.send({...row,channel:'sms'},message),e=>e.uncertain&&e.message==='SMS_NETWORK_UNKNOWN');
});
test('Nodemailer delivers through a real isolated local SMTP socket without reaching external mailboxes',async t=>{
  let received='';const sockets=new Set();
  const server=createServer(socket=>{
    sockets.add(socket);socket.on('close',()=>sockets.delete(socket));socket.setEncoding('utf8');socket.write('220 localhost ESMTP\r\n');let buffer='',data=false;
    socket.on('data',chunk=>{buffer+=chunk;let pos;
      while((pos=buffer.indexOf('\r\n'))>=0){const line=buffer.slice(0,pos);buffer=buffer.slice(pos+2);
        if(data){if(line==='.') {data=false;socket.write('250 queued locally\r\n');}else received+=line+'\r\n';continue;}
        if(/^EHLO|HELO/.test(line))socket.write('250-localhost\r\n250 8BITMIME\r\n');
        else if(line==='DATA'){data=true;socket.write('354 End with dot\r\n');}
        else if(line==='QUIT'){socket.end('221 bye\r\n');}else socket.write('250 OK\r\n');
      }
    });
  });
  t.after(async()=>{for(const socket of sockets)socket.destroy();await new Promise(resolve=>server.close(resolve));});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const config=notificationConfig({EMAIL_ENABLED:'true',SMTP_HOST:'127.0.0.1',SMTP_PORT:String(server.address().port),SMTP_LOCAL_PLAINTEXT:'true',SMTP_FROM:'sender@example.test'});
  const transport=createNotificationTransports(config);t.after(()=>transport.close());
  await transport.send({id:'local-only',channel:'email',recipient:'receiver@example.test'},{subject:'Local check',text:'Socket delivery checked',html:'<p>Socket delivery checked</p>'});
  assert.match(received,/To: receiver@example.test/);assert.match(received,/Socket delivery checked/);
});
