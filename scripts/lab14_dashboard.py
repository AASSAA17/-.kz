import csv, json, pathlib
import streamlit as st
ROOT=pathlib.Path(__file__).resolve().parents[1]
def read(path):
    file=ROOT/path
    return json.loads(file.read_text('utf-8')) if file.exists() else None
st.set_page_config(page_title='Съёмка.kz — управление проектом',page_icon='🎬',layout='wide')
st.title('Съёмка.kz — проект в одном окне')
st.caption('Арсен — интерфейс и пользовательский путь. Адильжан — API, данные и надёжность. Снимок на 3 декабря 2026 года.')
st.warning('Технический инкремент проверен локально. Независимая приёмка и реальные бронирования пилота ещё не подтверждены.')
with st.sidebar:
    st.header('Источники и границы')
    st.write('Новые метрики: локальные проверки и сохранённый eval. DORA: исторический снимок ЛЗ10, 25.09–06.11.2026, среда github-pages.')
    st.write('Н/Д означает отсутствие подтверждённого замера. Числа коммитов не являются throughput задач, релизами или состоявшимися арендами.')
    st.link_button('Открыть сайт','http://127.0.0.1:3005/')
    st.link_button('Открыть портфолио','http://127.0.0.1:8766/')
tab1,tab2,tab3,tab4=st.tabs(['Вехи и доказательства','Портфель WSJF','ИИ и PM-ассистент','Бюджет и риски'])
with tab1:
    st.subheader('От работающего MVP к пилоту владельцев')
    st.dataframe([
      {'Веха':'Каталог и заявка','Статус':'Реализовано','Доказательство':'server/app.mjs, tests/api.test.mjs'},
      {'Веха':'Права владельца, модерация и расписание','Статус':'Реализовано, проверено SQLite и PostgreSQL','Доказательство':'tests/marketplace-checks.mjs'},
      {'Веха':'Структурированный бриф → заявка → подтверждение','Статус':'Показан в браузере на изолированной БД','Доказательство':'docs/marketplace-sprint.md'},
      {'Веха':'Свободный текст RU/KZ','Статус':'Не допущен по качеству','Доказательство':'docs/labs/lz12/eval-results.json'},
      {'Веха':'Первый реальный независимый владелец','Статус':'Ожидает подключения','Доказательство':'Не заменяется автотестом'},
      {'Веха':'Повторные реальные аренды','Статус':'Н/Д','Доказательство':'Пилот не начат'}],hide_index=True,use_container_width=True)
    cols=st.columns(4)
    for col,label,value in zip(cols,['Deployments (история)','Частота (история)','Lead time (история)','CFR / восстановление'],['9','1,465 / нед.','54 с','Н/Д']): col.metric(label,value)
    st.caption('Источник: docs/labs/lz10/dora-results-2026-11-06.md. Это не текущие метрики Render + PostgreSQL.')
    st.subheader('Метрики потока')
    st.write('Фактические cycle time, p85, WIP и throughput задач: Н/Д — отсутствует подтверждённая выгрузка переходов за реальные спринты. В ЛЗ9 сохранена отдельно обозначенная симуляция двух спринтов.')
    pm=read('docs/labs/lz13/pm-results.json')
    if pm: st.dataframe([{'Окно':w['window'],'С':w['from'],'До (не включая)':w['untilExclusive'],**w['counts']} for w in pm['windows']],hide_index=True,use_container_width=True)
with tab2:
    st.write('WSJF = (ценность + срочность + снижение риска) / относительный размер. Оценки команды для обсуждения, не статистика рынка. WIP внедрения: одна инициатива.')
    with (ROOT/'docs/labs/lz14/wsjf.csv').open(encoding='utf-8') as f: rows=list(csv.DictReader(f))
    for row in rows:
        row['WSJF']=round(sum(int(row[k]) for k in ['businessValue','urgency','riskReduction'])/int(row['size']),3)
    rows.sort(key=lambda r:(-r['WSJF'],r['id']))
    st.dataframe(rows,hide_index=True,use_container_width=True)
    st.bar_chart([{'Инициатива':r['id'],'WSJF':r['WSJF']} for r in rows],x='Инициатива',y='WSJF',horizontal=True)
    st.write('Топ-3: защита прав и времени → публикация владельцем → подбор по брифу. Зависимость: подбор полезен только после появления опубликованной площадки и открытой смены.')
with tab3:
    result=read('docs/labs/lz12/eval-results.json')
    if result:
        cols=st.columns(3);cols[0].metric('Полное совпадение',f"{result['modelMetrics']['exact']}/30");cols[1].metric('Точность полей',f"{result['modelMetrics']['fieldAccuracy']*100:.2f}%");cols[2].metric('Выдуманные отсутствующие поля',result['modelMetrics']['inventedMissingFields'])
        st.write('Решение: структурированную форму используем; свободный текст пока не включаем. Порог: ≥95% полных разборов, 0 выдуманных обязательных полей, валидная схема во всех примерах.')
        st.dataframe([{'ID':r['id'],'Бриф':r['text'],'Верно':r.get('prediction')==r['gold'],'Эталон':json.dumps(r['gold'],ensure_ascii=False),'Ответ':r.get('raw',''),'Секунд':r['seconds']} for r in result['rows']],hide_index=True,use_container_width=True)
    pm=read('docs/labs/lz13/pm-results.json')
    if pm:
        st.subheader('PM-ассистент: реальные Git-данные')
        for w in pm['windows']:
            with st.expander(w['window']+' — источники и проверка'):
                st.json({'counts':w['counts'],'accepted':w['accepted'],'verification':w['verification'],'inferenceSeconds':w['inferenceSeconds'],'pipelineSeconds':w['pipelineSeconds']})
        st.info('Экономия человеческого времени пока не доказана: ручной baseline и хронометраж проверки студентами не предоставлены. Автоматическая сверка цитат не заменяет приёмку.')
with tab4:
    st.subheader('Бюджет пилота — учебные допущения, ₸')
    st.dataframe([{'Статья':'64 ч × 4 000 ₸, оценка труда','План':256000,'Факт':'Н/Д'},{'Статья':'Инфраструктурный лимит','План':15000,'Факт':'Н/Д'},{'Статья':'Привлечение владельцев','План':20000,'Факт':'Н/Д'},{'Статья':'Резерв 15%','План':43650,'Факт':'Не расход'},{'Статья':'Всего','План':334650,'Факт':'Н/Д'}],hide_index=True,use_container_width=True)
    st.caption('Это управленческий сценарий, а не оплаченные счета. Финансовый факт требует журнала расходов и учёта часов.')
    costs=read('docs/labs/lz12/costs.json')
    if costs:st.subheader('Бумажный расчёт инференса, USD');st.dataframe(costs['scenarios'],hide_index=True);st.caption(costs['limitations'])
    st.dataframe([{'Риск':'Нет независимых владельцев','Контроль':'Подключить 1 владельца до расширения каталога','Ответственный':'Арсен','Статус':'Открыт'},{'Риск':'Production-регистрация без SMS','Контроль':'Регистрация отключена до реального подтверждения','Ответственный':'Адильжан','Статус':'Блокирует пилот'},{'Риск':'Фото размещены без прав','Контроль':'Проверка владельца и фото при модерации','Ответственный':'Арсен','Статус':'Открыт'},{'Риск':'Ошибки ИИ','Контроль':'Свободный текст выключен','Ответственный':'Адильжан','Статус':'Снижен'},{'Риск':'Данные пилота и резервные копии','Контроль':'Размещение, retention, restore drill и роли до запуска','Ответственный':'Адильжан','Статус':'Открыт'}],hide_index=True,use_container_width=True)
    st.subheader('Зависимости')
    st.write('SMS — не подключён; фото — постоянные HTTPS-ссылки владельца, загрузка в хранилище отложена; правомерность и размещение данных — проверить перед реальным пилотом; GitHub-публикация — отдельное действие, локальные проверки не означают deployment.')
