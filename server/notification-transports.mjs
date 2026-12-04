import nodemailer from 'nodemailer';

export function notificationConfig(env=process.env,{production=false}={}) {
  const local=['127.0.0.1','localhost','::1'].includes(env.SMTP_HOST);
  const plain=env.SMTP_LOCAL_PLAINTEXT==='true'&&local&&!production;
  const email=env.EMAIL_ENABLED==='true', sms=env.SMS_ENABLED==='true';
  const port=Number(env.SMTP_PORT||465);
  if(email&&(!env.SMTP_HOST||!env.SMTP_FROM||!Number.isInteger(port)||port<1||port>65535||(!plain&&(!env.SMTP_USER||!env.SMTP_PASSWORD)))) throw new Error('Для email заполните SMTP_HOST, SMTP_PORT, SMTP_FROM, SMTP_USER и SMTP_PASSWORD.');
  if(email&&/\r|\n/.test(env.SMTP_FROM)) throw new Error('Некорректный SMTP_FROM.');
  if(sms&&(!env.SMSC_API_KEY||!env.SMSC_SENDER)) throw new Error('Для SMS заполните SMSC_API_KEY и согласованное SMSC_SENDER.');
  const site=env.NOTIFICATIONS_SITE_URL||'';
  if(site) {const url=new URL(site);if(url.origin!==site||!['http:','https:'].includes(url.protocol)||production&&url.protocol!=='https:')throw new Error('NOTIFICATIONS_SITE_URL должен быть origin сайта с HTTPS в production.');}
  return {email,sms,site, smtp:email?{host:env.SMTP_HOST,port,secure:port===465,requireTLS:!plain,ignoreTLS:plain,
    ...(plain?{}:{auth:{user:env.SMTP_USER,pass:env.SMTP_PASSWORD}}),connectionTimeout:10000,greetingTimeout:10000,socketTimeout:20000,disableFileAccess:true,disableUrlAccess:true}:null,
    from:env.SMTP_FROM,smsKey:env.SMSC_API_KEY,smsSender:env.SMSC_SENDER};
}
export class SendFailure extends Error {
  constructor(code,{retry=false,uncertain=false}={}){super(code);this.code=code;this.retry=retry;this.uncertain=uncertain;}
}
export function createNotificationTransports(config,{fetchImpl=fetch,mailer=nodemailer.createTransport}={}) {
  const smtp=config.email?mailer(config.smtp):null;
  return {
    email:config.email,sms:config.sms,site:config.site,
    async send(row,message) {
      if(row.channel==='email') {
        try {
          const result=await smtp.sendMail({from:config.from,to:row.recipient,subject:message.subject,text:message.text,html:message.html,
            messageId:`<${row.id}@semka-notifications.invalid>`,disableFileAccess:true,disableUrlAccess:true});
          if(!result.accepted?.length)throw new SendFailure('SMTP_REJECTED');
          return String(result.messageId||row.id);
        } catch(e) {
          if(e instanceof SendFailure)throw e;
          const response=Number(e.responseCode);
          if(response>=400)throw new SendFailure('SMTP_'+response,{retry:response<500});
          const safe=['ECONNREFUSED','EDNS','EAUTH'].includes(e.code);
          throw new SendFailure(safe?'SMTP_CONNECT':'SMTP_UNKNOWN',{retry:safe&&e.code!=='EAUTH',uncertain:!safe});
        }
      }
      try {
        const body=new URLSearchParams({apikey:config.smsKey,phones:row.recipient,mes:message.sms,sender:config.smsSender,id:row.id,fmt:'3',charset:'utf-8'});
        const response=await fetchImpl('https://smsc.kz/sys/send.php',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body,signal:AbortSignal.timeout(15000),redirect:'error'});
        if(!response.ok)throw new SendFailure('SMS_HTTP_UNKNOWN',{uncertain:true});
        const result=await response.json();
        if(result.error_code)throw new SendFailure('SMSC_'+Number(result.error_code),{retry:[3,4,6].includes(Number(result.error_code))});
        if(result.id===undefined||!Number(result.cnt))throw new SendFailure('SMS_RESPONSE_UNKNOWN',{uncertain:true});
        return String(result.id);
      } catch(e) {if(e instanceof SendFailure)throw e;throw new SendFailure('SMS_NETWORK_UNKNOWN',{uncertain:true});}
    },
    close(){smtp?.close();},
  };
}
