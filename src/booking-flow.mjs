const controls = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/;
export function validateContact(input) {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const rawPhone = typeof input.phone === "string" ? input.phone.trim() : "";
  const comment = typeof input.comment === "string" ? input.comment.trim() : "";
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  const digits = rawPhone.replace(/\D/g, "");
  const errors = {};
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) errors.email = 'Проверьте email для уведомлений.';
  if (name.length < 2 || name.length > 80 || controls.test(name)) errors.name = "Введите имя: от 2 до 80 символов.";
  if (rawPhone.length > 25 || !/^\+?[\d\s()-]+$/.test(rawPhone) || !/^[78]\d{10}$/.test(digits)) errors.phone = "Укажите телефон в формате +7 700 123 45 67.";
  if (comment.length > 1000 || controls.test(comment)) errors.comment = "Комментарий — до 1000 символов, без служебных знаков.";
  return { errors, values: { name, phone: errors.phone ? rawPhone : `+7${digits.slice(1)}`, comment, ...(email ? {email} : {}) }, valid: Object.keys(errors).length === 0 };
}

export function displayPhone(value) {
  const digits = value.replace(/\D/g, "");
  return /^[78]\d{10}$/.test(digits) ? `+7 ${digits.slice(1, 4)} ${digits.slice(4, 7)} ${digits.slice(7, 9)} ${digits.slice(9)}` : value;
}

export function moveBookingDate(value, offset) {
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function validBookingDate(value, first, last) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < first || value > last) return false;
  const parsed = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
}

export function nearbyTimes(schedule, target, duration, now = Date.now(), limit = 3) {
  if (!validBookingDate(target.date, "1000-01-01", "9998-12-31") || !/^(09|1\d|20):00$/.test(target.time) || !Number.isInteger(duration) || duration < 1 || duration > 8) return [];
  const seen = new Set();
  const targetHour = Number(target.time.slice(0, 2));
  return (Array.isArray(schedule) ? schedule : []).flatMap((day) => {
    if (!validBookingDate(day.date, target.date, "9998-12-31") || !Array.isArray(day.times)) return [];
    return day.times.flatMap((time) => {
      if (typeof time !== "string" || !/^(09|1\d|20):00$/.test(time) || Number(time.slice(0, 2)) + duration > 21) return [];
      const key = day.date + "/" + time;
      if (seen.has(key) || (day.date === target.date && time === target.time) || Date.parse(`${day.date}T${time}:00+05:00`) <= now) return [];
      seen.add(key);
      return [{ date: day.date, time, end: String(Number(time.slice(0, 2)) + duration).padStart(2, "0") + ":00" }];
    });
  }).sort((a, b) => a.date.localeCompare(b.date) || Math.abs(Number(a.time.slice(0, 2)) - targetHour) - Math.abs(Number(b.time.slice(0, 2)) - targetHour) || a.time.localeCompare(b.time)).slice(0, limit);
}
