export const preparationItems = [
  { id: "gear", text: "Проверить камеру, объективы и карты памяти" },
  { id: "power", text: "Зарядить аккумуляторы и взять запасные" },
  { id: "looks", text: "Подготовить одежду, образы и реквизит" },
  { id: "team", text: "Отправить команде время и план съёмки" },
  { id: "conditions", text: "Уточнить у студии доступ и оборудование" },
  { id: "backup", text: "Продумать резервный вариант и копирование файлов" },
];

export function defaultDayPlan(duration = 2) {
  return { start: "10:00", tasks: [
    { id: "setup", title: "Подготовка света и команды", minutes: 15 },
    { id: "shoot", title: "Основная съёмка", minutes: duration * 60 - 30 },
    { id: "wrap", title: "Сборы и проверка кадров", minutes: 15 },
  ], prepared: [] };
}

export function normalizeDayPlan(value, duration = 2) {
  const defaults = defaultDayPlan(duration);
  if (!value || typeof value !== "object") return defaults;
  const seen = new Set();
  const tasks = Array.isArray(value.tasks) ? value.tasks.filter((task) => {
    if (!task || typeof task.id !== "string" || !task.id || task.id.length > 80 || seen.has(task.id) ||
        typeof task.title !== "string" || !task.title.trim() || !Number.isInteger(task.minutes) || task.minutes < 1 || task.minutes > 480) return false;
    seen.add(task.id);
    return true;
  }).slice(0, 12).map((task) => ({ id: task.id, title: task.title.trim().slice(0, 100), minutes: task.minutes })) : defaults.tasks;
  return {
    start: typeof value.start === "string" && /^(09|1\d|20):00$/.test(value.start) ? value.start : defaults.start,
    tasks,
    prepared: Array.isArray(value.prepared) ? preparationItems.filter((item) => value.prepared.includes(item.id)).map((item) => item.id) : [],
  };
}

export function daySchedule(plan, duration) {
  const time = (minutes) => {
    const days = Math.floor(minutes / 1440);
    return `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}${days ? ` (+${days} д.)` : ""}`;
  };
  const start = Number(plan.start.slice(0, 2)) * 60;
  let cursor = start;
  const rows = plan.tasks.map((task) => {
    const from = cursor;
    cursor += task.minutes;
    return { ...task, from: time(from), through: time(cursor), outsideRental: cursor > start + duration * 60 };
  });
  const used = cursor - start;
  return { rows, used, remaining: Math.max(0, duration * 60 - used), overrun: Math.max(0, used - duration * 60), afterClosing: Math.max(0, Math.max(cursor, start + duration * 60) - 21 * 60), end: time(start + duration * 60) };
}

export function redistributePlan(plan, duration, reserve = 10) {
  if (!Number.isInteger(duration) || duration < 1 || duration > 8 || !Number.isInteger(reserve) || reserve < 0 || reserve > 30)
    throw new Error("Проверьте длительность аренды и резерв от 0 до 30 минут.");
  const clean = normalizeDayPlan(plan, duration);
  if (!clean.tasks.length) return clean;
  const available = duration * 60 - reserve - clean.tasks.length;
  if (available < 0) throw new Error("Для каждого этапа нужна хотя бы одна минута.");
  const total = clean.tasks.reduce((sum, task) => sum + task.minutes, 0);
  if (total === duration * 60 - reserve) return clean;
  const shares = clean.tasks.map((task, index) => {
    const exact = available * task.minutes / total;
    return { index, minutes: 1 + Math.floor(exact), fraction: exact - Math.floor(exact) };
  });
  const remainder = duration * 60 - reserve - shares.reduce((sum, share) => sum + share.minutes, 0);
  const ranked = [...shares].sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (let i = 0; i < remainder; i++) ranked[i].minutes++;
  return { ...clean, tasks: clean.tasks.map((task, index) => ({ ...task, minutes: shares[index].minutes })) };
}
