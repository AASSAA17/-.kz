export const PREPARATION_KEY = "semka-booking-preparation-v1";
export const preparationItems = [
  { id: "address", label: "Уточнить адрес и вход", detail: "Согласуйте со студией точку встречи и доступ в пространство." },
  { id: "team", label: "Сообщить время команде", detail: "Отправьте карточку съёмки участникам, без личной ссылки на заявку." },
  { id: "equipment", label: "Проверить технику и реквизит", detail: "Зарядите аккумуляторы, освободите карты памяти, соберите необходимое." },
  { id: "timing", label: "Подготовить кадры и тайминг", detail: "Заложите время на сборку, съёмку и освобождение площадки." },
  { id: "terms", label: "Согласовать условия аренды", detail: "Уточните оплату, оборудование, правила площадки и порядок отмены." },
];
const ids = new Set(preparationItems.map((item) => item.id));
const bookingId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const checksOnly = (value) => Array.isArray(value) ? [...new Set(value.filter((id) => ids.has(id)))] : [];

function storedRecords(raw, now) {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return [];
    return Object.entries(parsed).filter(([id, value]) => bookingId.test(id) && value && Number.isFinite(value.savedAt)
      && value.savedAt <= now && value.savedAt > now - 180 * 86400000)
      .map(([id, value]) => [id, { checks: checksOnly(value.checks), savedAt: value.savedAt }]);
  } catch { return []; }
}

export function readPreparation(raw, id, now = Date.now()) {
  return storedRecords(raw, now).find(([key]) => key === id)?.[1].checks || [];
}

export function writePreparation(raw, id, checks, now = Date.now()) {
  const entries = storedRecords(raw, now).filter(([key]) => key !== id);
  if (bookingId.test(id)) entries.push([id, { checks: checksOnly(checks), savedAt: now }]);
  entries.sort((a, b) => b[1].savedAt - a[1].savedAt);
  return JSON.stringify(Object.fromEntries(entries.slice(0, 20)));
}

const statusLabels = { pending: "Ожидает подтверждения", confirmed: "Подтверждена", cancelled: "Отменена", rejected: "Отклонена", expired: "Срок заявки истёк" };
const dateLabel = (value) => new Date(`${value}T12:00:00+05:00`).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Almaty" });
const money = (value) => new Intl.NumberFormat("ru-KZ").format(value) + " ₸";
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

// Select only session details. Never export bearer tokens, URLs or customer fields.
export function teamCard(booking, checkedAt) {
  const confirmed = booking.status === "confirmed";
  const status = statusLabels[booking.status] || "Статус не определён";
  const explanation = confirmed ? "Время подтверждено студией. Уточните адрес, вход и условия аренды у администратора." : "Эта карточка не подтверждает бронирование. Дождитесь решения студии или выберите новое время.";
  const checked = new Date(checkedAt).toLocaleString("ru-RU", { timeZone: "Asia/Almaty", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  const lines = ["СЪЁМКА.KZ / КАРТОЧКА ДЛЯ КОМАНДЫ", booking.locationName, dateLabel(booking.date),
    `${booking.startTime} — ${booking.endTime} · ${booking.duration} ч · время Астаны, UTC+5`,
    `Статус: ${status}`, `Стоимость аренды: ${money(booking.totalPrice)}; оплата вне сервиса.`,
    `Статус проверен: ${checked} по Астане.`, "",
    explanation,
    "Статус может измениться. Карточка содержит снимок на момент скачивания.", "", "ПОДГОТОВКА", ...preparationItems.map((item) => "□ " + item.label), "",
    "Для образцов карточек условия приведены для знакомства с сервисом и не являются предложением аренды."];
  const text = lines.join("\n");
  const html = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>Карточка съёмки</title><style>
    *{box-sizing:border-box}body{margin:0;padding:40px 20px;background:#f5f1e9;color:#292922;font-family:Arial,sans-serif}main{max-width:760px;margin:auto;background:#fffdf8;border:1px solid #ddd2c2;border-radius:16px;padding:48px}header{display:flex;justify-content:space-between;gap:20px;color:#8c4d32;font-size:12px;letter-spacing:2px}h1{font-size:52px;letter-spacing:-2px;margin:45px 0 18px;line-height:1.05}h2{font-size:19px}p{line-height:1.7;font-size:14px}.date{font-size:24px}.time{font-size:31px;margin:20px 0}.status{display:inline-block;padding:10px 14px;background:${confirmed ? "#e8efdf" : "#faebc8"};border-radius:6px}.details{border-block:1px solid #ddd2c2;padding:18px 0;margin:24px 0}ul{list-style:none;padding:0}li{padding:10px 0;font-size:14px}li:before{content:'□';margin-right:12px;color:#8c4d32}footer{border-top:1px solid #ddd2c2;margin-top:30px;padding-top:14px;color:#70695e;font-size:11px;line-height:1.7}@media(max-width:600px){body{padding:16px}main{padding:25px}h1{font-size:38px}.time{font-size:24px}header{flex-direction:column;gap:7px}}@media print{body{background:white;padding:0}main{border:0;padding:20px;max-width:none}h1{margin-top:30px}footer{font-size:10px}}
  </style></head><body><main><header><b>СЪЁМКА.KZ</b><span>КАРТОЧКА ДЛЯ КОМАНДЫ</span></header><h1>${escapeHtml(booking.locationName)}</h1><p class="date">${escapeHtml(dateLabel(booking.date))}</p><p class="time">${escapeHtml(booking.startTime)} — ${escapeHtml(booking.endTime)}</p><p>${escapeHtml(booking.duration)} ч · время Астаны, UTC+5</p><span class="status">${escapeHtml(status)}</span><div class="details"><p>Стоимость аренды: <b>${escapeHtml(money(booking.totalPrice))}</b><br>Оплата вне сервиса.</p><p>${escapeHtml(explanation)}</p></div><h2>До первого кадра</h2><ul>${preparationItems.map((item) => `<li>${escapeHtml(item.label)}</li>`).join("")}</ul><footer>Статус проверен: ${escapeHtml(checked)} по Астане.<br>Статус может измениться. Карточка содержит снимок на момент скачивания.<br>Для образцов карточек условия приведены для знакомства с сервисом и не являются предложением аренды.</footer></main></body></html>`;
  return { text, html };
}

export function downloadTeamCard(booking, checkedAt) {
  const url = URL.createObjectURL(new Blob([teamCard(booking, checkedAt).html], { type: "text/html;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `semka-shoot-${booking.date}.html`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
