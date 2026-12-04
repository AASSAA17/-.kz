import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  api,
  money,
  astanaDate,
  dateLabel,
  locationImage,
} from "./lib";
import { Icon, Link, ErrorBox, Loading } from "./ui";
import { Auth } from "./Auth";
import Planner from "./Planner";
import Compare, { CompareTray } from "./Compare.jsx";
import Discovery from "./Discovery";
import RecentSpaces from "./RecentSpaces";
import Assistant from './Assistant';
import CatalogFilters from './CatalogFilters';
import useCatalogState from './useCatalogState';
import useSavedSpaces from './useSavedSpaces';
import { catalogDefaults, catalogAmenities, filterCatalog } from './catalog-state.mjs';
import { comparisonIds, COMPARE_LIMIT } from "./comparison.mjs";
import "./styles.css";
import "./design.css";
import "./planner.css";
import "./cinema.css";
import "./experience.css";
import "./studio.css";
import "./continuity.css";
import "./hallmark.css";

const Admin = React.lazy(() => import("./Admin.jsx"));
const BookingRoom = React.lazy(() => import("./BookingRoom.jsx"));
const LocationDetail = React.lazy(() => import("./LocationDetail.jsx"));
const Director = React.lazy(() => import("./Director.jsx"));
const Owner = React.lazy(() => import('./Owner.jsx'));
const BriefSearch = React.lazy(() => import('./BriefSearch.jsx'));
const SavedSpaces = React.lazy(() => import('./SavedSpaces.jsx'));

function Header({ path, compareCount, savedCount }) {
  const [menu, setMenu] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    let active = true;
    api("/auth/session").then(d => { if (active) setSignedIn(d.authenticated); }).catch(() => { if (active) setSignedIn(false); });
    return () => { active = false; };
  }, [path]);
  useEffect(() => setMenu(false), [path]);
  return (
    <>
      <a className="skip" href="#main">
        Перейти к содержимому
      </a>
      <header className="site-header">
        <Link to="/" className="brand" aria-label="Съёмка.kz, главная">
          <span className="brand-icon">
            <Icon name="camera" size={23} />
          </span>
          съёмка<span className="brand-dot">.kz</span>
        </Link>
        <button
          className="menu-toggle"
          aria-label={menu ? "Закрыть меню" : "Открыть меню"}
          aria-expanded={menu}
          aria-controls="primary-nav"
          onClick={() => setMenu(!menu)}
        >
          <Icon name={menu ? "close" : "menu"} />
        </button>
        <nav id="primary-nav" className={menu ? "open" : ""} aria-label="Основная навигация" onClick={(event) => {
          if (event.target.closest("a")) setMenu(false);
        }}>
          <Link to="/#locations" className={path === "/" ? "active" : ""}>
            Локации
          </Link>
          <Link to="/discover" className={path === "/discover" ? "active" : ""} aria-current={path === "/discover" ? "page" : undefined} onClick={(event) => {
            if (path === "/discover" && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) event.preventDefault();
          }}>Подбор</Link>
          <Link to="/brief" className={path === '/brief' ? 'active' : ''}>По брифу</Link>
          <Link to="/planner" className={path === "/planner" ? "active" : ""} aria-current={path === "/planner" ? "page" : undefined} onClick={(event) => {
            if (path === "/planner" && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) event.preventDefault();
          }}>Планировщик</Link>
          <Link to="/director" className={path === "/director" ? "active" : ""} aria-current={path === "/director" ? "page" : undefined}>Режиссёрская</Link>
          <Link to="/compare" className={path === "/compare" ? "active" : ""} aria-current={path === "/compare" ? "page" : undefined} onClick={(event) => {
            if (path === "/compare" && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) event.preventDefault();
          }}>Сравнение{compareCount > 0 && <span className="nav-count">{compareCount}</span>}</Link>
          <Link to="/saved" className="mobile-registration">Моя подборка{savedCount > 0 ? ` (${savedCount})` : ""}</Link><Link to={signedIn ? "/profile" : "/login"} className="mobile-registration">{signedIn ? "Мои заявки" : "Войти"}</Link>
        </nav>
        <div className="header-right">
          <Link to="/saved" className="saved-header-link" aria-label={`Моя подборка, площадок: ${savedCount}`} aria-current={path === "/saved" ? "page" : undefined}><Icon name="heart" size={20}/>{savedCount > 0 && <span>{savedCount}</span>}</Link><span className="city">
            <Icon name="pin" size={15} />
            Астана
          </span>
          <Link to={signedIn ? "/profile" : "/login"} className="admin-link">{signedIn ? "Мои заявки" : "Войти"}</Link>
        </div>
      </header>
    </>
  );
}
function Footer() {
  return (
    <footer className="site-footer">
      <Link to="/" className="brand">
        съёмка<span className="brand-dot">.kz</span>
      </Link>
      <Link to="/director">Режиссёрская</Link>
      <Link to="/owner">Владельцам площадок</Link>
      <span>© {new Date().getFullYear()} Съёмка.kz</span>
      <Link to="/admin">
        Модерация и управление <Icon name="diagonal" size={14} />
      </Link>
      <a href="/team.html">Команда проекта</a>
      <a href="https://github.com/AASSAA17/-.kz/blob/semka-shoot-planner/docs/image-credits.md" target="_blank" rel="noopener noreferrer">Источники фотографий</a>
    </footer>
  );
}

function spacesLabel(count) {
  const category = new Intl.PluralRules("ru").select(count);
  return {
    one: "пространство",
    few: "пространства",
    many: "пространств",
    other: "пространства",
  }[category];
}

const shootFormats = [
  { id: "portrait", title: "Портрет и истории", detail: "Мягкий свет и характер", image: "loft", matches: (loc) => loc.amenities?.includes("Естественный свет") },
  { id: "brand", title: "Бренд и предметы", detail: "Чистый фон для вашей идеи", image: "cyclorama", matches: (loc) => loc.type === "Циклорама" },
  { id: "lifestyle", title: "Lifestyle и семья", detail: "Зелень и живая атмосфера", image: "garden", matches: (loc) => loc.type === "Сад" || loc.type === "Лофт" },
  { id: "video", title: "Клип и большая команда", detail: "Простор и фактуры", image: "hangar", matches: (loc) => loc.type === "Ангар" },
];

function Home({ locations, error, retry, selected, toggleCompare, saved, toggleSaved }) {
  const [criteria, setCriteria, catalogSearch] = useCatalogState();
  const { type: filter, scene: format, q: search, sort, crew, budget, saved: savedOnly, amenities, owners: ownersOnly, date: appliedDate, duration: totalDuration } = criteria;
  const field = key => value => setCriteria(old => ({ ...old, [key]: typeof value === 'function' ? value(old[key]) : value }));
  const setFilter=field('type'), setFormat=field('scene'), setSearch=field('q'), setSort=field('sort'), setCrew=field('crew'), setBudget=field('budget'), setSavedOnly=field('saved'), setAmenities=field('amenities'), setOwnersOnly=field('owners');
  const [heroType, setHeroType] = useState(filter);
  const [searchDate, setSearchDate] = useState(appliedDate);
  const [searchDuration, setSearchDuration] = useState(totalDuration);
  const [response, setResponse] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [shared, setShared] = useState(null);
  const availabilityKey = appliedDate + '/' + totalDuration;
  const current = response?.key === availabilityKey && response.refresh === refresh ? response : null;
  const availability = current?.data || null;
  const finding = Boolean(appliedDate && !current);
  const findError = current?.error || '';
  useEffect(() => { setHeroType(filter); setSearchDate(appliedDate); setSearchDuration(totalDuration); }, [filter, appliedDate, totalDuration]);
  useEffect(() => {
    if (!appliedDate) return;
    const controller = new AbortController();
    api('/locations/availability?' + new URLSearchParams({ date: appliedDate, duration: totalDuration }), { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setResponse({ key: availabilityKey, refresh, data }); })
      .catch(error => { if (!controller.signal.aborted) setResponse({ key: availabilityKey, refresh, error: error.message }); });
    return () => controller.abort();
  }, [availabilityKey, appliedDate, totalDuration, refresh]);
  const resultsHeading = useRef(null);
  function resetFilters() {
    setCriteria({ ...catalogDefaults, amenities: [] });
    setResponse(null);
  }
  function findSpaces(event) {
    event.preventDefault();
    setCriteria(old => ({ ...old, date: searchDate, duration: searchDuration, type: heroType, scene: '' }));
    setRefresh(value => value+1);
    document.getElementById('locations')?.scrollIntoView({ block: 'start' });
    resultsHeading.current?.focus({ preventScroll: true });
  }
  const categories = [
    "Все локации",
    "Лофт",
    "Циклорама",
    "На открытом воздухе",
    "Сад",
    "Ангар",
    ...[...new Set(locations.map(l => l.type))].filter(type => !['Лофт','Циклорама','На открытом воздухе','Сад','Ангар','Крыша'].includes(type)),
  ];
  const timesById = new Map(availability?.locations.map(({ id, times }) => [id, times]));
  const budgetLabel = totalDuration > 1 ? `за ${totalDuration} ч` : "в час";
  const favoritesForPlan = saved.filter((id) => locations.some((loc) => loc.id === id)).slice(0, 3);
  const plannerParams = new URLSearchParams({ locations: favoritesForPlan.join(",") });
  if (availability) {
    plannerParams.set("date", availability.date);
    plannerParams.set("duration", availability.duration);
  }
  function detailLink(id, time) {
    const query = new URLSearchParams({ duration: totalDuration, from: 'catalog', catalog: catalogSearch });
    if (appliedDate) query.set('date', appliedDate);
    if (crew) query.set('crew', crew);
    if (budget) query.set('budget', budget);
    if (time) query.set('time', time);
    return '/locations/' + id + '?' + query;
  }
  const list = filterCatalog(locations, criteria, { saved, availability });
  const chips = [
    ...(filter !== 'Все локации' ? [{ key: 'type', label: filter, clear: () => setFilter('Все локации') }] : []),
    ...(search ? [{ key: 'q', label: `Поиск: ${search}`, clear: () => setSearch('') }] : []),
    ...(format ? [{ key: 'scene', label: shootFormats.find(item=>item.id===format)?.title, clear: () => setFormat('') }] : []),
    ...(appliedDate ? [{ key: 'date', label: dateLabel(appliedDate), clear: () => field('date')('') }] : []),
    ...(totalDuration > 1 ? [{ key: 'duration', label: `Аренда: ${totalDuration} ч`, clear: () => field('duration')(1) }] : []),
    ...(crew ? [{ key: 'crew', label: `Команда: ${crew} чел.`, clear: () => setCrew(0) }] : []),
    ...(budget ? [{ key: 'budget', label: `До ${money(budget)} ${budgetLabel}`, clear: () => setBudget(0) }] : []),
    ...amenities.map(name=>({ key: name, label: name, clear: () => setAmenities(old=>old.filter(n=>n!==name)) })),
    ...(ownersOnly ? [{ key: 'owners', label: 'Площадки владельцев', clear: () => setOwnersOnly(false) }] : []),
    ...(savedOnly ? [{ key: 'saved', label: 'Избранное', clear: () => setSavedOnly(false) }] : []),
    ...(sort !== 'default' ? [{ key: 'sort', label: sort === 'price' ? 'Сначала дешевле' : 'Сначала просторнее', clear: () => setSort('default') }] : []),
  ];
  const catalogPath='/' + (catalogSearch ? '?' + catalogSearch : '') + '#locations';
  async function shareCatalog() {
    try { await navigator.clipboard.writeText(window.location.origin + catalogPath); setShared({ path: catalogPath, copied: true }); }
    catch { setShared({ path: catalogPath, copied: false }); }
  }
  return (
    <>
      <section className="discovery-hero" aria-labelledby="discovery-title">
        <div className="discovery-content">
          <div className="discovery-intro">
            <h1 id="discovery-title">Локации для съёмок в Астане</h1>
            <p>Студии, лофты и открытые площадки. Выберите дату и свободное время.</p>
            <div className="discovery-actions">
              <Link to="/brief" className="button hero-brief">Подобрать по брифу <Icon name="spark" size={18} /></Link>
              <a href="#locations" className="button hero-secondary">Смотреть локации <Icon name="diagonal" size={18} /></a>
            </div>
            <Link to="/director" className="hero-workspace-link">Есть идея? Соберите бриф и тайминг <Icon name="arrow" size={15} /></Link>
          </div>
          <figure className="hero-picture" aria-hidden="true">
            <img src="/images/studio-daylight.webp" alt="" fetchPriority="high" width="1536" height="1024" />
          </figure>
          <form className="discovery-search" onSubmit={findSpaces}>
            <label><span>Тип площадки</span><select disabled={finding} value={heroType} onChange={e => setHeroType(e.target.value)}>{categories.map(c => <option key={c}>{c}</option>)}</select></label>
            <label><span>Дата съёмки</span><input disabled={finding} type="date" min={astanaDate()} max={astanaDate(90)} value={searchDate} onChange={e => setSearchDate(e.target.value)} /></label>
            <label><span>Длительность</span><select disabled={finding} value={searchDuration} onChange={e => setSearchDuration(Number(e.target.value))}>{[1,2,3,4,5,6,7,8].map(n => <option key={n} value={n}>{n} ч</option>)}</select></label>
            <button className="button primary" disabled={finding || !locations.length}>{finding ? "Проверяем…" : "Найти локацию"}<Icon name="search" /></button>
          </form>
          {findError && <div className="discovery-error" role="alert">{findError}</div>}
        </div>
      </section>
      <RecentSpaces locations={locations} />
      <section className="shoot-formats section" aria-labelledby="formats-title">
        <div className="formats-heading"><div><h2 id="formats-title">Что будем снимать?</h2></div><p>Выберите формат, чтобы сузить подборку.</p></div>
        <div className="format-grid">{shootFormats.map((item, index) => <button key={item.id} type="button" aria-pressed={format === item.id} onClick={() => {
          setCriteria(old => ({ ...old, scene: format === item.id ? "" : item.id, type: "Все локации", q: "", saved: false }));
          document.getElementById("locations")?.scrollIntoView();
          resultsHeading.current?.focus({ preventScroll: true });
        }}>
          <img src={"/images/" + item.image + ".jpg"} alt="" loading="lazy" /><span className="format-number">0{index + 1}</span>
          <span className="format-copy"><strong>{item.title}</strong><small>{item.detail}</small></span><span className="format-arrow"><Icon name={format === item.id ? "check" : "diagonal"} size={18} /></span>
        </button>)}</div>
      </section>
      <section id="locations" className="catalog section">
        <div className="section-heading">
          <div>
            <h2 ref={resultsHeading} tabIndex={-1}>Площадки для съёмок</h2>
          </div>
          <p>
            Подберите площадку по времени, бюджету и размеру команды.
          </p>
        </div>
        <div className="catalog-tool-row"><Link className="catalog-share-button" to="/saved"><Icon name="heart" size={17}/>Моя подборка{saved.length > 0 ? ` (${saved.length})` : ""}</Link><CatalogFilters criteria={criteria} onApply={setCriteria} locations={locations} saved={saved} availability={availability} count={chips.length} /><button className="catalog-share-button" onClick={shareCatalog}><Icon name="share" size={17} />{shared?.path === catalogPath && shared.copied ? "Ссылка скопирована" : "Поделиться подборкой"}</button></div>
        <div className="catalog-tools">
          <div className="filters" aria-label="Тип локации">
            {categories.map((cat) => (
              <button
                key={cat}
                className={cat === filter ? "selected" : ""}
                aria-pressed={cat === filter}
                onClick={() => setCriteria(old => ({ ...old, type: cat, scene: "" }))}
              >
                {cat}
              </button>
            ))}
            <button aria-pressed={savedOnly} className={savedOnly ? "selected saved-filter" : "saved-filter"} onClick={() => setSavedOnly(!savedOnly)}>
              <Icon name="heart" size={16} /> Избранное {saved.length > 0 && saved.length}
            </button>
          </div>
          <div className="catalog-controls">
            <label className="search-field">
              <Icon name="search" size={18} />
              <input
                maxLength={80}
                placeholder="Название или атмосфера"
                aria-label="Найти локацию"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <select aria-label="Размер команды" value={crew} onChange={(e) => setCrew(Number(e.target.value))}>
              <option value={0}>Любая команда</option>
              {Array.from({ length: 25 }, (_,i) => <option key={i+1} value={i+1}>{i+1} чел.</option>)}
            </select>
            <select aria-label="Максимальный бюджет" value={budget} onChange={(e) => setBudget(Number(e.target.value))}>
              <option value={0}>Любой бюджет</option>
              {[...new Set([15000, 25000, 40000, 80000, budget].filter(Boolean))].sort((a,b)=>a-b).map(value => (
                <option key={value} value={value}>До {money(value)} {budgetLabel}</option>
              ))}
            </select>
            <select
              aria-label="Сортировка локаций"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              <option value="default">По умолчанию</option>
              <option value="price">Сначала дешевле</option>
              <option value="space">Сначала просторнее</option>
            </select>
          </div>
        </div>
        <div className="catalog-quick" aria-label="Удобства площадки">
          {catalogAmenities.map(name=><button key={name} aria-pressed={amenities.includes(name)} onClick={()=>setAmenities(old=>old.includes(name)?old.filter(a=>a!==name):[...old,name])}><Icon name={amenities.includes(name)?'check':'plus'} size={15} />{name}</button>)}
          <button aria-pressed={ownersOnly} onClick={()=>setOwnersOnly(!ownersOnly)}><Icon name="users" size={15} />Площадки владельцев</button>
          {(amenities.length>0||ownersOnly||filter!=='Все локации'||search||crew||budget||format||savedOnly||availability) && <button className="catalog-reset" onClick={resetFilters}>Сбросить всё <Icon name="close" size={14} /></button>}
        </div>
        <div className="catalog-meta">
          <span>
            {finding ? "Проверяем свободные часы…" : `${list.length} ${spacesLabel(list.length)}`}
          </span>
          <span>{appliedDate ? dateLabel(appliedDate) + " · " + totalDuration + " ч" : totalDuration > 1 ? `Полная аренда за ${totalDuration} ч · время Астаны` : "Цены за час · время Астаны"}</span>
        </div>
        {chips.length > 0 && <div className="catalog-active" aria-label="Активные условия поиска">{chips.map(chip => <button key={chip.key} onClick={chip.clear} aria-label={'Убрать условие: ' + chip.label}>{chip.label}<Icon name="close" size={14} /></button>)}</div>}
        {shared?.path === catalogPath && !shared.copied && <label className="catalog-share-fallback">Скопируйте ссылку<input readOnly value={window.location.origin + catalogPath} onFocus={e=>e.target.select()} /></label>}
        <p className="compare-catalog-hint"><Icon name="compare" size={17} /> Выберите до трёх площадок, чтобы сравнить стоимость и удобства.</p>
        {savedOnly && favoritesForPlan.length > 0 && (
          <Link className="button catalog-plan" to={"/planner?" + plannerParams}>
            <Icon name="calendar" size={17} /> {favoritesForPlan.length === 1 ? "Расписание избранной локации" : `Сравнить избранное · ${favoritesForPlan.length} локации`} <Icon name="arrow" size={16} />
          </Link>
        )}
        <div aria-live="polite" className="sr-only">{finding ? "Проверяем доступность площадок" : `Найдено: ${list.length}`}</div>
        {error ? (
          <>
            <ErrorBox>{error}</ErrorBox>
            <button className="button" onClick={retry}>
              Попробовать снова
            </button>
          </>
        ) : finding || !locations.length ? (
          <div className="catalog-skeleton" role="status" aria-label="Проверяем площадки">{[1,2,3,4,5,6].map(n=><div key={n}><span /><i /><i /></div>)}</div>
        ) : findError ? (
          <div className="catalog-fetch-error"><ErrorBox>{findError}</ErrorBox><button className="button" onClick={()=>setRefresh(v=>v+1)}>Проверить ещё раз</button><button className="button" onClick={()=>field("date")("")}>Смотреть без даты</button></div>
        ) : list.length === 0 ? (
          <div className="empty">
            <Icon name="search" size={32} />
            <h3>{savedOnly && !saved.length ? "Избранное пока пусто" : "Подходящих площадок не найдено"}</h3>
            <p>{savedOnly && !saved.length ? "Нажмите на сердечко, чтобы сохранить площадку в этом браузере." : "Попробуйте другую дату, длительность или сбросьте фильтры."}</p>
            <button
              className="button"
              onClick={resetFilters}
            >
              Сбросить фильтры
            </button>
          </div>
        ) : (
          <div className="location-grid">
            {list.map((loc) => (
              <article className="location-card" key={loc.id}>
                <button type="button" className="save-location" aria-label={"Избранное: " + loc.name} aria-pressed={saved.includes(loc.id)} onClick={() => toggleSaved(loc.id)}>
                  <Icon name="heart" size={20} />
                </button>
                <Link to={detailLink(loc.id)} className="location-card-main">
                <div className="card-image">
                  <img src={locationImage(loc)} alt={loc.name} loading="lazy" />
                </div>
                <div className="card-body">
                  <div className="card-title">
                    <h3>{loc.name}</h3>
                  </div>
                  <span className="card-type">{loc.type}{loc.demo ? ', образец карточки' : ''}</span>
                  <p>{loc.shortDescription || loc.description}</p>
                  <div className="card-specs">
                    <span>
                      <Icon name="grid" size={15} />
                      {loc.area} м²
                    </span>
                    <span>
                      <Icon name="users" size={15} />
                      до {loc.capacity} человек
                    </span>
                  </div>
                  <div className="card-price">
                    <span>
                      <b>{money(loc.price * totalDuration)}</b>{totalDuration > 1 ? " за " + totalDuration + " ч" : " / час"}
                    </span>
                    <span>
                      Подробнее <Icon name="arrow" size={16} />
                    </span>
                  </div>
                </div>
                </Link>
                <button className="compare-card-button" aria-pressed={selected.includes(loc.id)} disabled={!selected.includes(loc.id) && selected.length >= COMPARE_LIMIT} onClick={() => toggleCompare(loc.id)}>
                  <Icon name={selected.includes(loc.id) ? "check" : "compare"} size={17} />{selected.includes(loc.id) ? "В сравнении" : "Сравнить площадку"}{!selected.includes(loc.id) && selected.length >= COMPARE_LIMIT && <span>Лимит 3</span>}
                </button>
                {availability && (
                  <div className="card-times">
                    <span>Свободное начало</span>
                    <div>
                      {timesById.get(loc.id)?.slice(0, 3).map((time) => (
                        <Link key={time} to={detailLink(loc.id, time)} aria-label={loc.name + ", " + time}>{time}</Link>
                      ))}
                      {timesById.get(loc.id)?.length > 3 && <Link to={detailLink(loc.id)}>Все слоты</Link>}
                    </div>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
        <p className="demo-note">
          Карточки с пометкой «Образец» приведены
          для знакомства с сервисом.
        </p>
      </section>
      <section className="faq section" aria-labelledby="faq-title">
        <div><h2 id="faq-title">Перед первой заявкой</h2><p>Всё, что нужно знать перед бронированием.</p><Link className="text-link" to="/planner">Перейти к расписанию <Icon name="arrow" size={17} /></Link></div>
        <div className="faq-items">{[
          ["Как понять, сколько стоит вся съёмка?", "В сравнении укажите длительность: стоимость аренды пересчитается для каждой площадки. Там же можно задать общий бюджет и размер команды. Цена на участника, справочный расчёт, разделение оплаты на сайте не предусмотрено."],
          ["Свободное время одинаковое у всех площадок?", "У каждой площадки своё расписание. В планировщике можно выбрать до трёх локаций и включить «Только общие слоты», чтобы увидеть время, которое подходит всем выбранным вариантам."],
          ["Нужно ли платить при оформлении заявки?", "Оплата на сайте не принимается. После отправки заявка ожидает подтверждения администратора и удерживает интервал на два рабочих часа студии. Рабочее время, с 09:00 до 21:00 по Астане."],
          ["Можно ли сохранить подборку для команды?", "Да. Добавьте площадки в сравнение и нажмите «Поделиться сравнением». Ссылка сохранит площадки, длительность, размер команды, бюджет и выбранную дату. В «Режиссёрской» можно дополнительно скачать бриф и шот-лист."],
          ["Это реальные предложения студий?", "Карточки с пометкой «Образец» помогают познакомиться с сервисом. Площадки владельцев появляются после проверки карточки; цену и расписание ведёт владелец."],
        ].map(([question, answer]) => <details key={question} name="booking-questions"><summary>{question}<Icon name="plus" size={19} /></summary><p>{answer}</p></details>)}</div>
      </section>
      <section className="director-callout section" aria-labelledby="director-callout-title">
        <img src="/images/rooftop.jpg" alt="" loading="lazy" />
        <div>
          <h2 id="director-callout-title">Соберите съёмку по кадрам.</h2>
          <p>Подберите площадки под свет, команду и бюджет. Составьте шот-лист и скачайте бриф для команды.</p>
          <Link to="/director" className="button primary">Открыть режиссёрскую <Icon name="diagonal" size={18} /></Link>
        </div>
      </section>
      <section id="how" className="how section">
        <h2>
          От идеи до съёмки.
          <br />
          Всего три шага.
        </h2>
        <div className="steps">
          {[
            [
              "Найдите своё место",
              "Посмотрите пространство, условия и стоимость. Выберите то, что подходит вашей идее.",
              "search",
            ],
            [
              "Выберите время",
              "Свободные часы уже в расписании. Стоимость аренды рассчитывается сразу.",
              "calendar",
            ],
            [
              "Получите подтверждение",
              "Оставьте заявку. Студия проверит её, а статус будет доступен по вашей личной ссылке.",
              "check",
            ],
          ].map(([title, text, icon]) => (
            <div key={title}>
              <div className="step-top">
                <Icon name={icon} size={27} />
              </div>
              <h3>{title}</h3>
              <p>{text}</p>
            </div>
          ))}
        </div>
      </section>
      <section id="about" className="about section">
        <div>
          <h2>
            Хороший кадр
            <br />
            начинается с места.
          </h2>
        </div>
        <div>
          <p>
            Мы, Арсен и Адильжан, сооснователи Съёмка.kz. Делаем поиск локации
            понятным: всё важное о пространстве, времени и цене, в одном месте.
          </p>
          <p>
            Сервис помогает пройти путь от выбора площадки до подтверждения
            заявки. Без оплаты на сайте и лишних сообщений.
          </p>
          <a href="#locations" className="text-link">
            Найти место для съёмки <Icon name="arrow" />
          </a>
        </div>
      </section>
    </>
  );
}

function decodePathSegment(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}
function App() {
  const favorites = useSavedSpaces();
  const [path, setPath] = useState(window.location.pathname);
  const [selected, setSelected] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    if (window.location.pathname === "/compare" && params.has("locations")) return comparisonIds(params.get("locations"));
    try { return comparisonIds(JSON.parse(localStorage.getItem("semka-compare-locations"))); } catch { return []; }
  });
  function toggleCompare(id) {
    setSelected((previous) => previous.includes(id) ? previous.filter((value) => value !== id) : previous.length < COMPARE_LIMIT ? [...previous, id] : previous);
  }
  useEffect(() => {
    try { localStorage.setItem("semka-compare-locations", JSON.stringify(selected)); } catch { /* Selection stays available for this visit. */ }
  }, [selected]);
  const [locations, setLocations] = useState([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [error, setError] = useState("");
  async function load() {
    setCatalogLoading(true);
    setError("");
    try {
      const d = await api("/locations");
      setLocations(d.locations);
      setSelected((previous) => previous.filter((id) => d.locations.some((loc) => loc.id === id)));
    } catch (e) {
      setError(e.message);
    } finally { setCatalogLoading(false); }
  }
  useEffect(() => {
    load();
    const onPath = () => {
      setPath(window.location.pathname);
      load();
      const params = new URLSearchParams(window.location.search);
      if (window.location.pathname === "/compare" && params.has("locations")) setSelected(comparisonIds(params.get("locations")));
      if (window.location.hash)
        setTimeout(
          () =>
            document
              .getElementById(window.location.hash.slice(1))
              ?.scrollIntoView(),
          30,
        );
    };
    window.addEventListener("popstate", onPath);
    return () => window.removeEventListener("popstate", onPath);
  }, []);
  useEffect(() => {
    if (locations.length && window.location.hash)
      document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, [locations]);
  const detail = path.match(/^\/locations\/([^/]+)$/);
  const status = path.match(/^\/booking\/([^/]+)$/);
  const loc =
    detail &&
    locations.find((l) => String(l.id) === decodePathSegment(detail[1]));
  useEffect(() => {
    const titles = { "/": "Пространство для вашей истории", "/discover": "Подбор под вашу идею", "/director": "Режиссёрская и план съёмки", "/compare": "Сравнение площадок", "/planner": "Расписание площадок", "/login": "Войти", "/profile": "Мои заявки", "/admin": "Кабинет студии" };
    titles['/saved'] = 'Моя подборка'; titles['/complete-account'] = 'Завершение регистрации'; titles['/owner'] = 'Кабинет владельца'; titles['/brief'] = 'Подбор по брифу';
    document.title = `${loc ? loc.name : status ? "Статус заявки" : titles[path] || "Съёмочные пространства"}, Съёмка.kz`;
  }, [path, loc, Boolean(status)]);
  return (
    <>
      <div className="site-intro" aria-hidden="true">
        <span className="site-intro-mark"><Icon name="camera" size={28} /></span>
        <span>съёмка<span className="brand-dot">.kz</span></span>
      </div>
      <Header path={path} savedCount={favorites.saved.length} compareCount={selected.filter((id) => locations.some((loc) => loc.id === id)).length} />
      <main id="main">
        {(favorites.error || favorites.temporary && path !== "/saved") && <div className="section saved-storage-message"><ErrorBox>{favorites.error || "Браузер не разрешил сохранение. Избранное и заметки доступны только до закрытия страницы."}</ErrorBox></div>}
        {path === '/saved' ? <React.Suspense fallback={<Loading text="Открываем подборку…"/>}><SavedSpaces locations={locations} loading={catalogLoading} error={error} retry={load} {...favorites} selected={selected} toggleCompare={toggleCompare}/></React.Suspense> : path === '/owner' ? <React.Suspense fallback={<Loading />}><Owner /></React.Suspense> : path === '/brief' ? <React.Suspense fallback={<Loading />}><BriefSearch selected={selected} toggleCompare={toggleCompare} /></React.Suspense> : ["/login", "/register", "/verify-phone", "/profile", "/complete-account"].includes(path) ? (<Auth path={path} />) : path === "/admin" ? (
          <React.Suspense fallback={<Loading text="Открываем кабинет студии…" />}><Admin locations={locations} /></React.Suspense>
        ) : status ? (
          <React.Suspense fallback={<Loading text="Открываем вашу съёмку…" />}><BookingRoom key={status[1]} token={status[1]} locations={locations} /></React.Suspense>
        ) : detail ? (
          loc ? (
            <React.Suspense fallback={<Loading text="Открываем площадку…" />}><LocationDetail
              key={loc.id}
              location={loc}
              saved={favorites.saved.includes(loc.id)}
              toggleSaved={() => favorites.toggleSaved(loc.id)}
              selected={selected}
              toggleCompare={toggleCompare}
            /></React.Suspense>
          ) : catalogLoading ? <Loading /> : error ? (
            <div className="section">
              <ErrorBox>{error}</ErrorBox>
              <button className="button" onClick={load}>
                Повторить
              </button>
            </div>
          ) : locations.length ? (
            <div className="empty">
              <h1>Локация не найдена</h1>
              <Link to="/">Вернуться к каталогу</Link>
            </div>
          ) : (
            <Loading />
          )
        ) : path === "/" ? (
          <Home locations={locations} error={error} retry={load} selected={selected} toggleCompare={toggleCompare} saved={favorites.saved} toggleSaved={favorites.toggleSaved} />
        ) : path === "/compare" ? (
          <Compare locations={locations} error={error} retry={load} selected={selected} toggle={toggleCompare} />
        ) : path === "/discover" ? (
          <Discovery locations={locations} error={error} retry={load} selected={selected} toggleCompare={toggleCompare} />
        ) : path === "/planner" ? (
          <Planner locations={locations} error={error} retry={load} />
        ) : path === "/director" ? (
          <React.Suspense fallback={<Loading text="Открываем Режиссёрскую…" />}><Director locations={locations} error={error} retry={load} /></React.Suspense>
        ) : (
          <div className="empty">
            <h1>Этого кадра ещё нет</h1>
            <p>Страница не найдена.</p>
            <Link to="/" className="button primary">
              На главную
            </Link>
          </div>
        )}
      </main>
      {(path === "/" || path === "/saved" || path === "/discover" || detail) && <CompareTray locations={locations} selected={selected} toggle={toggleCompare} />}
      <Footer />
      <Assistant path={path} />
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
