import React, { useEffect, useRef, useState } from 'react';
import { api } from './lib';
import { Icon, Link } from './ui';
import './assistant.css';

export default function Assistant({ path }) {
  const dialog = useRef(null), question = useRef(null), end = useRef(null), request = useRef(null);
  const [messages, setMessages] = useState([]), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [messages, busy, error]);
  useEffect(() => { if (dialog.current?.open) dialog.current.close(); }, [path]);
  const prompts = path === '/owner' ? ['Как разместить свою площадку?', 'Где открыть свободное время?', 'Как подтвердить заявку?'] : ['Как подобрать локацию?', 'Нужна тишина для интервью', 'Нужно ли оплачивать заявку?'];
  async function ask(text) {
    if (request.current || text.trim().length < 3) return;
    const controller = new AbortController(); request.current = controller;
    setBusy(true); setError(''); setMessages(previous => [...previous.slice(-10), { role: 'user', text }]);
    if (question.current) question.current.value = '';
    try {
      const answer = await api('/assistant', { method: 'POST', body: JSON.stringify({ question: text }), signal: controller.signal });
      if (!controller.signal.aborted) setMessages(previous => [...previous, { role: 'assistant', ...answer }]);
    } catch (e) { if (!controller.signal.aborted) setError(e.message); }
    finally { if (request.current === controller) { request.current=null; setBusy(false); } }
  }
  function cancelRequest() { request.current?.abort(); request.current=null; setBusy(false); }
  return <>
    <button className="assistant-launch" aria-haspopup="dialog" aria-controls="site-assistant" onClick={() => { dialog.current.showModal(); question.current?.focus(); }}>
      <Icon name="spark" size={21} /><span>ИИ-помощник</span>
    </button>
    <dialog ref={dialog} id="site-assistant" className="assistant-dialog" aria-labelledby="assistant-title" onClose={cancelRequest} onClick={e => { if(e.target===e.currentTarget) dialog.current.close(); }}>
      <header><div className="assistant-emblem"><Icon name="spark" size={23} /></div><div><h2 id="assistant-title">На связи со съёмкой</h2><p>Помощник по сервису</p></div><button aria-label="Закрыть помощника" onClick={() => dialog.current.close()}><Icon name="close" /></button></header>
      <div className="assistant-body">
        <div className="assistant-welcome"><span className="eyebrow">ОТ ВОПРОСА К ДЕЙСТВИЮ</span><h3>С чего начнём?</h3><p>Помогу разобраться с площадками, расписанием и заявкой. Можно спросить на русском или қазақша.</p></div>
        <div className="assistant-prompts">{prompts.map(text=><button key={text} disabled={busy} onClick={()=>ask(text)}>{text}</button>)}</div>
        <div role="log" aria-live="polite" aria-relevant="additions" className="assistant-messages">{messages.map((m,i)=><div key={i} className={'assistant-message '+m.role}>
          {m.role==='user' ? <p>{m.text}</p> : <><span className="assistant-mode">{m.mode==='ai' ? 'ИИ · проверенная справка' : 'Справочник сервиса'}</span>{m.cards.map(card=><section key={card.id}><h4>{card.title}</h4><p>{card.text}</p><Link className="assistant-action" to={card.href} onClick={()=>dialog.current.close()}>{card.title}</Link></section>)}<small>{m.notice}</small></>}
        </div>)}</div>
        {busy && <p role="status" className="assistant-thinking"><span /> Подбираю полезные разделы…</p>}
        {error && <p role="alert" className="assistant-error">{error}</p>}<div ref={end} />
      </div>
      <form onSubmit={e=> { e.preventDefault(); ask(question.current.value); }}><label className="sr-only" htmlFor="assistant-question">Ваш вопрос</label><textarea ref={question} id="assistant-question" placeholder="Например: как разместить студию?" minLength={3} maxLength={1000} rows={2} required disabled={busy} onKeyDown={e=> { if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form.requestSubmit(); } }} /><button disabled={busy} aria-label="Отправить вопрос"><Icon name="arrow" /></button><small>Здесь достаточно вопроса о сервисе — без контактов и личных ссылок. Диалог хранится только до перезагрузки страницы.</small></form>
    </dialog>
  </>;
}
