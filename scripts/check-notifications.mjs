import nodemailer from 'nodemailer';
import { notificationConfig } from '../server/notification-transports.mjs';

let transport;
try {
  const config=notificationConfig(process.env,{production:process.env.NODE_ENV==='production'});
  if(config.email) {
    transport=nodemailer.createTransport(config.smtp);await transport.verify();
    console.log('SMTP: соединение и авторизация прошли. Письмо не отправлялось.');
  } else console.log('Email отключён. Заполните SMTP-настройки в .env и задайте EMAIL_ENABLED=true.');
  console.log(config.sms?'SMS: настройки заполнены; баланс и доставка не проверялись.':'SMS отключены. Нужны аккаунт провайдера, API-ключ и согласованное имя отправителя.');
} catch {
  console.error('Проверка не пройдена. Проверьте .env, TLS, пароль приложения Gmail и доступность сервера. Секреты в журнал не выводятся.');process.exitCode=1;
} finally {transport?.close();}
