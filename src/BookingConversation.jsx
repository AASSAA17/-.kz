import React, { useEffect, useId, useRef, useState } from 'react';
import { api } from './lib';
import { ErrorBox, Icon, Loading } from './ui';
import { mergeMessages } from './conversation-state.mjs';
import './conversation.css';

const time = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Almaty' });
export default function BookingConversation({ token, bookingId, title, unreadMessages = 0, onSeen, onOpen }) {
  const base = bookingId ? '/owner/bookings/' + bookingId : '/bookings/' + token;
  const dialogId = useId(), inputId = useId();
  const dialog = useRef(null), end = useRef(null), body = useRef(null), textarea = useRef(null);
  const refresh = useRef(null), latest = useRef(''), requestId = useRef(null), scrollLatest = useRef(false), mounted = useRef(true), seen = useRef(onSeen);
  const [open, setOpen] = useState(false), [tab, setTab] = useState('messages');
  const [summary, setSummary] = useState(null), [messages, setMessages] = useState([]), [events, setEvents] = useState([]), [page, setPage] = useState(null);
  const [ready, setReady] = useState(false), [error, setError] = useState(''), [draft, setDraft] = useState(''), [sending, setSending] = useState(false), [olderBusy, setOlderBusy] = useState(false);
  const sendLock = useRef(false);
  const activeRequest = useRef(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { seen.current = onSeen; }, [onSeen]);
  useEffect(() => {
    if (!open && bookingId) return;
    const controller = new AbortController(); let loading = false;
    activeRequest.current = controller;
    if (open) { setReady(false); setOlderBusy(false); setMessages([]); setEvents([]); setPage(null); latest.current = ''; scrollLatest.current = true; }
    async function load() {
      if (loading || controller.signal.aborted) return;
      loading = true;
      try {
        if (!open) { const value = await api(base + '/conversation?summary=1', { signal: controller.signal }); if (!controller.signal.aborted) { setSummary(value); setError(''); } return; }
        if (tab === 'history') { const value = await api(base + '/history', { signal: controller.signal }); if (!controller.signal.aborted) { setEvents(value.events); setReady(true); setError(''); } return; }
        let more;
        do {
          const initial = !latest.current;
          const nearBottom = !body.current || body.current.scrollHeight - body.current.scrollTop - body.current.clientHeight < 48;
          const value = await api(base + '/conversation' + (initial ? '' : '?after=' + latest.current), { signal: controller.signal });
          if (controller.signal.aborted) return;
          if (initial) setPage({ before: value.before, hasMore: value.hasMore });
          if (nearBottom) scrollLatest.current = true;
          setMessages(old => mergeMessages(old, value.messages)); setSummary(value); setReady(true); setError('');
          if (value.messages.length) latest.current = value.messages.at(-1).id;
          if (value.unread > 0 && latest.current) {
            const receipt = await api(base + '/conversation/read', { method: 'POST', body: JSON.stringify({ through: latest.current }), signal: controller.signal });
            if (controller.signal.aborted) return;
            setSummary(old => ({ ...old, unread: receipt.unread }));
          }
          more = !initial && value.hasMore;
        } while (more && !controller.signal.aborted);
      } catch (e) { if (!controller.signal.aborted) setError(e.message); }
      finally { loading = false; }
    }
    refresh.current = load; load();
    const tick = setInterval(load, open ? 15000 : 30000);
    return () => { controller.abort(); clearInterval(tick); refresh.current = null; };
  }, [base, open, tab, bookingId]);
  useEffect(() => {
    if (!open || tab !== 'messages' || !scrollLatest.current || !messages.length) return;
    const container = body.current, last = container?.querySelector('.conversation-message:last-child');
    const padding = container ? parseFloat(getComputedStyle(container).paddingTop) : 0;
    if (last && last.offsetHeight > container.clientHeight - padding * 2) {
      container.scrollTop += last.getBoundingClientRect().top - container.getBoundingClientRect().top - padding;
    } else end.current?.scrollIntoView({ block: 'nearest' });
    scrollLatest.current = false;
  }, [messages, open, tab]);
  async function loadOlder() {
    if (olderBusy || !page?.before) return; setOlderBusy(true); setError('');
    const controller = activeRequest.current;
    try {
      const value = await api(base + '/conversation?before=' + page.before, { signal: controller.signal });
      if (!mounted.current || controller.signal.aborted) return;
      setMessages(old => mergeMessages(old, value.messages)); setPage({ before: value.before, hasMore: value.hasMore });
    } catch (e) { if (mounted.current && !controller.signal.aborted) setError(e.message); }
    finally { if (mounted.current && !controller.signal.aborted) setOlderBusy(false); }
  }
  async function submit(e) {
    e.preventDefault(); if (sendLock.current || !draft.trim()) return;
    sendLock.current = true; setSending(true); setError(''); requestId.current ||= crypto.randomUUID();
    try {
      const result = await api(base + '/conversation', { method: 'POST', body: JSON.stringify({ text: draft, requestId: requestId.current }) });
      if (!mounted.current) return;
      setDraft(''); requestId.current = null; scrollLatest.current = true;
      setMessages(old => mergeMessages(old, [result.message])); await refresh.current?.(); textarea.current?.focus();
    } catch (e) { if (mounted.current) setError(e.message); }
    finally { sendLock.current = false; if (mounted.current) setSending(false); }
  }
  function show(next) { setTab(next); setError(''); setOpen(true); onOpen?.(); dialog.current.showModal(); }
  const count = bookingId ? unreadMessages : summary?.unread || 0;
  return <div className="conversation-access">
    <div className="conversation-actions"><button type="button" className="button" aria-haspopup="dialog" aria-controls={dialogId} disabled={summary?.available === false} onClick={() => show('messages')}><Icon name="message" size={20} />Сообщения{count > 0 && <span className="conversation-count" aria-label={'Новых сообщений: ' + count}>{count}</span>}</button><button type="button" className="button" aria-haspopup="dialog" aria-controls={dialogId} onClick={() => show('history')}><Icon name="clock" size={20} />История заявки</button></div>
    {!open && error && <ErrorBox>{error}</ErrorBox>}
    {!bookingId && summary?.available === false && <p className="conversation-note">У образца карточки нет владельца для переписки. История заявки доступна.</p>}
    <dialog ref={dialog} id={dialogId} className="conversation-dialog" aria-labelledby={dialogId + '-title'} onClose={() => { setOpen(false); seen.current?.(); }} onClick={e => { if (e.target === e.currentTarget) dialog.current.close(); }}>
      <header><div><h2 id={dialogId + '-title'}>Сообщения и история</h2><p>{title}</p></div><button type="button" aria-label="Закрыть переписку" onClick={() => dialog.current.close()}><Icon name="close" size={24} /></button></header>
      <nav aria-label="Раздел заявки"><button type="button" aria-pressed={tab === 'messages'} onClick={() => setTab('messages')}>Переписка</button><button type="button" aria-pressed={tab === 'history'} onClick={() => setTab('history')}>История</button><button type="button" aria-label="Обновить переписку" onClick={() => refresh.current?.()}><Icon name="refresh" size={20} /></button></nav>
      <div className="conversation-body" ref={body}>
        {error && <><ErrorBox>{error}</ErrorBox><button type="button" className="button" onClick={() => refresh.current?.()}>Повторить загрузку</button></>}
        {!ready && !error ? <Loading /> : tab === 'history' ? <ol className="conversation-history">{events.map(event => <li key={event.id}><strong>{event.label}</strong><time dateTime={event.createdAt}>{time.format(new Date(event.createdAt))} по Астане</time></li>)}{ready && !events.length && <li>Событий пока нет.</li>}</ol> : <>
          {page?.hasMore && <button type="button" className="button conversation-older" disabled={olderBusy} onClick={loadOlder}>{olderBusy ? 'Загружаем…' : 'Показать ранние сообщения'}</button>}
          <div role="log" aria-live="polite" aria-relevant="additions" aria-label="Переписка по заявке">{messages.map(message => <article className={'conversation-message' + (message.sender === summary?.actor ? ' own' : '')} key={message.id}><div><strong>{message.sender === 'owner' ? 'Владелец' : 'Клиент'}</strong><time dateTime={message.createdAt}>{time.format(new Date(message.createdAt))}</time></div><p>{message.text}</p></article>)}</div>
          {ready && !messages.length && <p className="conversation-empty">Сообщений пока нет. Здесь можно уточнить вход, оборудование и подготовку к съёмке.</p>}
          {ready && !summary?.canWrite && <p className="conversation-note">{summary?.available ? 'Заявка закрыта. Переписка доступна для чтения.' : 'Переписка с владельцем недоступна для образца карточки.'}</p>}<div ref={end} />
        </>}
      </div>
      {tab === 'messages' && ready && summary?.canWrite && <form onSubmit={submit}><label htmlFor={inputId}>Сообщение {bookingId ? 'клиенту' : 'владельцу'}</label><textarea ref={textarea} id={inputId} rows={2} maxLength={2000} required value={draft} disabled={sending} onChange={e => { setDraft(e.target.value); requestId.current = null; }} /><div><small>До 2 000 символов. Не отправляйте данные карт и документы.</small><button className="button primary" disabled={sending || !draft.trim()}>{sending ? 'Отправляем…' : 'Отправить'}<Icon name="arrow" size={20} /></button></div></form>}
      <footer>Личная переписка. Обновляется каждые 15 секунд.</footer>
    </dialog>
  </div>;
}
